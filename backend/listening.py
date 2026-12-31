"""Explicit conversation boundaries for the on-device companion.

Only natural pauses are sent to the rig from the microphone. These decisions
use the submitted words. Neither the audio nor a predicted mental state is
stored here. The latest explicit request supersedes an earlier preference.
"""
from __future__ import annotations

from dataclasses import dataclass
import re
import time

from .performance import SOFT, serious
from .shared_pause import save_request
from .utterance import direct_request

_LISTEN = re.compile(
    r"只想找人|只想(?:先|安静地?|跟你|和你|自己)?说(?:说|给你听|一会儿|几句)|只想说|只想(?:先)?倾诉|只用听|只听就好|就听着|先听听我|听我说|让我说完|别给.{0,4}(?:建议|办法)|"
    r"(?:别|不要|不想听|不想让你|不用)(?:再|跟我|给我)?(?:讲|听|说|给我?)?(?:道理|大道理|分析|追问|问|开导|安慰|提建议|建议|找办法)|"
    r"陪我安静|我想倾诉|先听着|只想吐槽|听我吐槽|[别不要]{1,2}打断"
)
_RELEASE = re.compile(
    r"帮我(?:查|搜)|查一查|查一下|上网查|联网查|给我.{0,9}(?:建议|办法)|从哪.{0,5}开始|先做什么|第一步|怎么(?:办|做|说|回|选)|可以问|问我吧|帮我(?:想|分析|看看|理|决定|写)|"
    r"(?:正常|自然)(?:点|些|一点)|给我.{0,4}开头|可以自然|跟我说说|告诉我|可以聊|说说你|帮我放松|让我.{0,4}放松|你觉得|你什么看法|你有什么办法|想听(?:你的|听你)|该不该|支个招|聊点别的|正常聊|换个话题|带我看看|给我指一?指"
)
_MUTED = re.compile(
    r"不要出声|别出声|别念出来|不要念出来|不要朗读|只用文字|只发文字|别读出来|"
    r"先?别放语音|别用语音|不要语音|不用语音|关掉语音|关闭语音|文字就好|只打字|打字就好|打字回复|文字回答|不要发声音"
)
_SOUND = re.compile(r"用语音(?:回|说|读|聊)|可以(?:出声|说话)|念给我听|读给我听|打开语音|恢复语音|开声音")
_SPACE = re.compile(r"安安静静地?陪|安静地?陪|静静地?陪|陪我(?:安静|静静|坐一会)|不想说话|陪我静|陪我待一会")
_SILENCE = re.compile(
    r"不用(?:回我|回复|回答|说话)|先?别(?:说话|回答|回复|回我)|不要(?:说话|回复|回答)|"
    r"什么(?:话)?都(?:不要|不必|不用|别)说|不需要(?:回答|回复)|就点(?:点)?头(?:就好|吧)?|"
    r"只要(?:静静地?陪我|点(?:点)?头)|陪我(?:坐|待)一会儿?就好"
)
_ONCE = re.compile("这次|这一条|这条|这句|这一句|这一回|这段")
_DIRECT = re.compile(r"只想|只要|先别|(?:你|就|请|今晚|现在|今天|以后|先|暂时|，|。|^)(?:不要|别|不用|不需要|什么|只用|就点头)")
_QUESTION = re.compile(r"[？?]|(?:吗|愿不愿意|想不想|好不好|对不对|要不要|能不能)[呀啊呢吧嘛。！!~～… ]*$")
_SOLUTION = re.compile(r"建议你|建议先|不妨|试着|试试|要不要|不如|你可以(?:先|试|去|找|把)|要不你|你应该|你需要做|你得先|深呼吸|来做个练习")


def wants_listener(text):
    text = direct_request(text)
    return bool(_LISTEN.search(text) or SOFT.search(text))


def short_name(facts):
    """A greeting may display a name that was explicitly saved as a name."""
    for f in facts:
        if f.get("key") not in {"称呼", "昵称", "名字"}:
            continue
        words = f.get("value", "").strip("。！ ")
        hit = re.fullmatch(
            r"(?:(?:希望你|你|请你?)?(?:以后|平时)?(?:叫我|我叫|我的(?:名字|昵称)(?:叫|是)|喊我|称呼我))?"
            r"([\u3400-\u9fffA-Za-z·]{1,12}?)(?:就好|就行|吧|哦)?", words
        )
        if hit and not re.search(r"不|别|忘记|我|你|叫|名字|以后|昵称|口令|密码|记得|宠物|应该|喜欢|觉得", hit[1]):
            return hit[1]
    return ""


@dataclass(frozen=True)
class Boundary:
    listen: bool
    quiet: bool
    silent: bool
    mute: bool


def boundaries(text, history=(), facts=()):
    listen = mute = False
    for f in facts:
        if f.get("key") == "陪伴方式":
            value = f.get("value", "")
            listen = wants_listener(value)
            mute = bool(_MUTED.search(value))
    # Keep "let me finish" in effect until invited to help. Time limits
    # are for temporary requests, never for explicitly saved preferences.
    now = time.time()
    for row in [x for x in history if x["role"] == "user"][-8:]:
        if now - row.get("created_at", now) > 3600 or save_request(row["content"]):
            continue
        message = direct_request(row["content"])
        if _ONCE.search(message):
            # “正常聊吧，这句只用文字” releases listening for later turns,
            # but mutes just this line. Keep the two preferences independent.
            parts = re.split(r"[，,。.!！?？]", message)
            if any(not _ONCE.search(part) and re.search("正常聊|聊点别的|换个话题",part)
                   for part in parts if part):
                listen = False
            continue
        if _LISTEN.search(message) or SOFT.search(message):
            listen = True
        elif _RELEASE.search(message):
            listen = False
        if _MUTED.search(message):
            mute = True
        elif _SOUND.search(message):
            mute = False
    request = direct_request(text)
    short = bool(_SPACE.search(request))
    written = bool(re.search("打字|用文字|发文字|文字回答|文字回复", request))
    silent = bool(not written and _SILENCE.search(request) and (_DIRECT.search(request) or len(request)<18))
    if written and _RELEASE.search(request):
        listen = False
    elif wants_listener(text) or short or silent:
        listen = True
    elif _RELEASE.search(request):
        listen = False
    if written or _MUTED.search(request):
        mute = True
    elif _SOUND.search(request):
        mute = False
    return Boundary(listen, short or silent, silent, mute or short or silent)


def listening_words(words):
    parts = re.findall(r"[^。！？!?]+[。！？!?]?", words)
    return "".join(s for s in parts if not _QUESTION.search(s) and not _SOLUTION.search(s)).strip()


def receive(text, boundary, mood, level):
    """Small anticipatory action during prompt evaluation, never a verdict."""
    if boundary.quiet:
        tone = "quiet"
    elif serious(text) or mood in {"sad", "hurt", "tired", "anxious", "angry"} and level >= .51:
        tone = "soft"
    elif mood == "happy" and level >= .69 and not boundary.listen:
        tone = "bright"
    else:
        tone = "attentive"
    return {"type": "receive", "attention": tone, "listen": boundary.listen}

