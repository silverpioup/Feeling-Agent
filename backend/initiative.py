"""Observable choices for a single turn, decoded before the spoken lines.

The model chooses a conversational goal and a physical beat together with
the words. We constrain what the room can do, not what the user must feel.
"""
from __future__ import annotations
from dataclasses import dataclass
import json
import re

from . import conversation_style as style
from . import reading, relaxation
from .utterance import direct_request


# One token per action keeps the local decoder from favouring the first
# syllable of a familiar gesture or word. The UI only receives the label.
_PURPOSES = {
    "倾听": ("L", "只在朋友想接着说时，简短回应"),
    "共情": ("E", "在意朋友经历的落差，表达你的感受"),
    "澄清": ("Q", "确实不清楚时只问一个问题"),
    "梳理": ("R", "留意矛盾，理清两件事"),
    "出主意": ("P", "有求助时给一个能做到的选择"),
    "代拟": ("D", "帮忙写话，直接给能用的原话"),
    "分享": ("S", "平常聊天，回答问题或分享你的想法"),
    "庆祝": ("J", "分享一件喜事"),
    "修复": ("F", "回应朋友的纠正"),
    "查证": ("V", "用已返回的资料作答"),
    "回想": ("M", "回忆伙伴以前说过的事"),
    "道别": ("G","好好道别，尊重朋友结束谈话的意愿"),
    "邀放松": ("U", "朋友想减压，给他一个可选的音乐或舒展入口"),
    "缓一缓": ("B", "朋友想平静时，提议一起缓一缓"),
    "查天气": ("W", "需要本地天气预报"),
    "查新闻": ("N", "需要近期新闻标题"),
    "查百科": ("K", "需要查百科核实一个公共知识点"),
}
_CODES = {code: k for k,(code,_) in _PURPOSES.items()}

TOUCH = {
    "cheng": ("捻衣角", "拢发"),
    "lin": ("推镜", "理袖口"),
    "nuan": ("打拍子", "抚星坠"),
}
SUBTLE = ("侧耳", "垂眸", "静候", "舒肩", "颔首")
REFLECT = ("思量", "托腮", "掌心", "对照")
OPEN = ("眼亮", "合掌", "小欢呼")
# Affordances by character. Different dominant actions in a vulnerable
# moment prevent the three rigs all converging on a hand over the heart.
CARE = {
    "cheng": ("轻按心口", "捻衣角", "舒肩", "掌心", "垂眸", "静候", "拢发", "思量"),
    "lin": ("推镜", "理袖口", "思量", "对照", "颔首", "垂眸", "托腮", "静候"),
    "nuan": ("侧耳", "掌心", "舒肩", "合掌", "托腮", "颔首", "思量", "静候"),
}
USUAL = {
    "cheng": ("侧耳", "托腮", "颔首", "眼亮", "合掌"),
    "lin": ("侧耳", "掌心", "舒肩", "眼亮"),
    "nuan": ("眼亮", "打拍子", "抚星坠", "垂眸", "对照"),
}
VOICE = {
    "cheng": "和熟人说话，先留意那个容易被忽略的小细节，再说自己的感受。少用劝人的祈使句。",
    "lin": "留意两件容易混在一起的事。需要办法时只挑最有用的一步，说具体。用生活里的话，别做评判。",
    "nuan": "对朋友抓住的那个瞬间有点自己的反应。可以直说替朋友高兴或不平。低落时收敛，避免漂亮话和比喻。",
}
_ASK = re.compile(r"从哪.{0,5}开始|先做什么|具体建议|第一步|怎么(?:办|开口|做|想|说|回|才|选)|如何|给.{0,10}(?:建议|办法)|帮我(?:想|分析|看看|理理|写|决定)|有.{0,4}(?:建议|办法)|支个招|我该|你觉得|我能.{0,6}吗")
_ECHO = re.compile(r"又是这句|说过了|重复|别老|别总|换个说法|你没听|你没懂|不对[，。]|不是这个意思|别再|跟你说过")
_NEGATE = re.compile(r"别|不要|不想|少|不用|停止|不要老")
_AVOID = {
    "点头|点着头": ("颔首",), "眼镜|镜框": ("推镜",), "头发|拢发": ("拢发",),
    "胸口|心口": ("轻按心口",), "歪头|侧头": ("侧耳",), "衣角|袖口": ("理袖口", "捻衣角"),
    "低头|垂眸": ("垂眸",), "欢呼": ("小欢呼",), "合掌": ("合掌",), "拍子": ("打拍子",),
    "托腮|下巴": ("托腮",), "摆手": ("摆手",),
}
_NOMOVE = re.compile(r"(?:别|不要|不用|不必)(?:老是|一直|再|总是|总|老|乱|做|有|这么){0,3}(?:动手|比划|手势|做动作|小动作|摆手势|挥手|做手势|动了)|少点动作|手放下|手(?:也|先|暂时){0,2}别动")
_RESTORE = re.compile(r"自然点|恢复动作|可以动|随意点|不用忍着|做动作吧")
_OVERLOAD = re.compile(r"喘不过气|紧张|平静|心慌|焦虑|心跳|停不下来|缓一缓|一团乱|乱糟糟|想不通|理不清|乱麻|脑子很乱")


def _blocked(text, history, persona):
    """Adjust to the viewer's feedback, scoped to this speaker's recent turns."""
    avoid = set()
    for line in [text, *(r["content"] for r in reversed(history) if r["role"] == "user"
                        and r.get("persona") == persona)][:6]:
        q = direct_request(line)
        if _RESTORE.search(q):
            break
        if _NOMOVE.search(q):
            return set(REFLECT + OPEN + TOUCH[persona] + ("轻按心口", "摆手", "颔首"))
        for clause in q.split("，"):
            if _NEGATE.search(clause):
                for words, beats in _AVOID.items():
                    if re.search(words, clause):
                        avoid.update(beats)
    return avoid


def needs_help(text):
    return bool(_ASK.search(text) or style.draft(text))


def leaving(text):
    plain = direct_request(text).strip("，。？！!? ")
    return not (style.draft(text) or re.search("别说晚安|先不说晚安|还不想睡|不要说再见|不想说再见", plain)) and bool(
        re.search(r"(?:^|，)(?:我|今天|今晚|咱们|我们|那|嗯){0,3}(?:先不聊了|不聊啦|就聊到这|先睡了|先走了|晚安|拜拜|明天见|下次再聊|再见)(?:啦|了|呀|吧|哦|啊|喽|咯)?(?:，|$)", plain)
        or re.search(r"(?:对我|跟我|和我|给我|想听你|陪我).{0,8}(?:说|道).{0,5}(?:晚安|再见)", plain))


def _goals(text, listening, care, last):
    if style.correction(text):
        return ("修复",)
    if leaving(text):
        return ("道别",)
    if listening:
        return ("倾听", "共情")
    if style.draft(text) or re.search("给我.{0,5}开头|帮我.{0,4}措辞", text):
        return ("代拟",)
    if last in ("出主意", "梳理", "缓一缓", "代拟") and re.search(r"(?:试了|不行|没用|不管用|没效果|没帮助|不适合|做不到|这个办法|换个办法)", text):
        return ("澄清", "共情", "出主意") if _ASK.search(text) else ("共情", "澄清", "梳理")
    if _ASK.search(text):
        choices = (("出主意", "梳理") if re.search("哪.{0,4}开始|给我.{0,4}办法|先做什么|支个招|具体建议", text)
                   else ("出主意", "澄清", "梳理", "分享"))
        if re.search(r"(?:怎么|如何).{0,5}(?:回|说|问|开口)|怎么和.{0,6}说", text):
            choices = ("代拟",)
    elif style.good_news(text) and not care:
        choices = ("庆祝", "分享", "共情")
    elif last in ("代拟", "出主意", "澄清", "梳理") and re.search("如果|那要|那他|那她|那我|要是|可他|那怎么", text):
        choices = ("出主意", "梳理", "代拟")
    elif care:
        choices = ("倾听", "共情", "梳理", "澄清") if last else ("倾听", "共情", "梳理")
    else:
        choices = ("倾听", "共情", "分享", "澄清", "梳理", "出主意")
    if wants_memory(text):
        choices = ("回想", *choices) if not re.search("记得|提过|我说过|之前说", text) else ("回想",)
    if (last != "缓一缓" and _OVERLOAD.search(text) and not re.search("不想|别|不用|不要|拒绝", text)
            and (not needs_help(text) or re.search("平静|缓一缓|放松|心慌|心跳", text))):
        choices += ("缓一缓",)
    if (last not in ("邀放松", "缓一缓") and relaxation.can_suggest(text) and not needs_help(text)
            and not wants_memory(text)):
        choices += ("邀放松",)
    if last == "澄清" and "澄清" in choices and len(choices)>1:
        choices = tuple(x for x in choices if x!="澄清")
    return tuple(dict.fromkeys(choices))


@dataclass
class Initiative:
    goals: tuple
    beats: tuple
    care: bool
    listen: bool
    note: str
    avoid: tuple = ()
    choice: dict | None = None

    def grammar(self, tones, brief, cited=()):
        # Compact constrained output lowers decode latency. Only authored
        # categories appear in the grammar. Never interpolate user content.
        def alternatives(key, keys):
            if self.choice and key in self.choice:
                keys = (self.choice[key],)
            return " | ".join(json.dumps(k, ensure_ascii=False) for k in keys)
        goals = (self.choice["goal"],) if self.choice else self.goals
        more = "" if brief or cited else r' ("\n[" line)?'
        return "\n".join((
            'root ::= "[" goal "/" beat "/" line' + more,
            "goal ::= " + alternatives("code", (_PURPOSES[g][0] for g in goals)),
            "beat ::= " + alternatives("beat", self.beats),
            "tone ::= " + alternatives("tone", tones),
            'line ::= tone "]" (' + alternatives("item", cited) + ')' if cited else
            r'line ::= tone "]" [^/／｜\\|<>{}\x5b\x5d\x00-\x1f]{1,88}',
        )) + "\n"

    def goal_name(self, code):
        return _CODES.get(code, code)

    async def decide(self, goal, beat, emit):
        if self.choice or goal not in self.goals or beat not in self.beats:
            return
        self.choice = dict(goal=goal, beat=beat, care=self.care, listen=self.listen)
        if self.avoid:
            self.choice["avoid"] = list(self.avoid)
        if emit:
            intent = dict(self.choice)
            if goal in reading.KINDS:
                intent["goal"] = "查证"
                if beat not in ("思量","垂眸","对照","侧耳","推镜"):
                    intent["beat"] = "垂眸" if "思量" in self.avoid else "思量"
            await emit({"type": "intent", **intent})


def options(pid, text, history, moment, *, listening, care, enabled=False, grounded=False, quiet=False, private=False):
    past = [r for r in reversed(history) if r["role"] == "assistant" and r.get("persona") == pid]
    recent = [r["response_beat"] for r in past if r.get("response_beat")]
    last = next((r["response_goal"] for r in past if r.get("response_goal")), "")
    actual = moment.get("beat") if isinstance(moment, dict) else None
    if isinstance(actual, str) and actual and actual not in recent[:1]:
        recent.insert(0, actual)
    goals = _goals(text, listening, care, last)
    if private:
        goals = tuple(g for g in goals if g not in ("邀放松", "缓一缓", "回想")) or ("倾听", "共情")
    lookups, direct = reading.proposals(text, enabled,
        refuse=private or grounded or listening or quiet or style.identity(text) or style.draft(text)
        or style.correction(text) or (care and not reading_requested(text)))
    if grounded:
        goals, pool = ("查证",), ("思量", "对照", "垂眸", "侧耳")
    elif direct:
        goals, pool = lookups, ("思量", "垂眸", "对照")
    elif quiet or listening:
        pool = SUBTLE
    elif goals == ("出主意", "梳理") or goals == ("代拟",):
        pool = REFLECT + tuple(k for k in TOUCH[pid] if k != "打拍子") + ("垂眸",)
    elif care or "代拟" in goals or (last in ("代拟","出主意") and not style.good_news(text)):
        pool = CARE[pid]
    else:
        pool = CARE[pid] + USUAL[pid] + ("摆手",)
        if "庆祝" in goals:
            pool = tuple(dict.fromkeys(OPEN + TOUCH[pid] + (("掌心",) if pid=="nuan" else ("舒肩", "掌心", "颔首", "侧耳"))))
        goals += lookups
    avoid = _blocked(text, history, pid)
    available = tuple(x for x in pool if x not in avoid) or ("静候",)
    skip = max(0, min(len(available)-2, 5))
    beats = tuple(x for x in available if x not in recent[:skip])
    note = ("先自己判断此刻朋友希望被怎么对待，选回应方式和身体动作。"
            "倾听就留一点空，共情说出在意的细节，梳理区分事实和担心，澄清只问一个关键问题。"
            "留意最近的变化。回应现在的话，不劝人睡觉，不评价朋友的性格，不重复上一句。" + VOICE[pid])
    if care or "代拟" in goals:
        note += ("只用朋友原话中确知的信息。数字和单位照原话保留，也可以全略去。"
                 "在忙不代表没睡觉，没提到的时间、数量、物品、过程和他人的心思都不要补。")
    if care and not listening and "代拟" not in goals:
        note += "留意朋友自己说的感受，口语一点，说出你关心的那个细节。别替任何人找原因，也别想象对方所处的环境、天气或身体感受。"
    if "代拟" in goals:
        note += "代拟先想清要传达的事。用第一人称，保留对方的立场，别擅自和解或道歉。"
    if goals == ("出主意", "梳理"):
        note += "朋友想要一个小而实在的第一步。用一句话说清楚可以先做什么。"
    if last:
        note += f"上次是{last}。听清新进展，别套用上一句。"
    if last in ("出主意", "梳理", "缓一缓", "代拟") and re.search("试了|不行|没用|不管用|没效果|没帮助|不适合|做不到|换个办法",text):
        note += "上一个办法碰壁了。别再劝对方重复做。听清卡在哪里，若需要，再一起换条路。"
    if last == "澄清":
        note += "上一次刚问过问题，这次先回答，别连着发问。"
    if goals == ("代拟",):
        note += "请直接写这句话，保留问题的重点，别用“你可以说”做开头。"
    elif last in ("代拟", "出主意", "梳理") and re.search("如果|要是|那他|那我", text):
        note += "这是在追问上个办法遇到阻碍怎么办。针对这一种假设，给一个具体能做的应对，不打发人去休息。"
    if direct:
        note = "只提取用户要查的类别和短检索词。"
    if "回想" in goals:
        note += "选择回想时，第一句只填用户提到的主题词，程序会按主题翻阅本次聊天后再请你回答。"
    if "邀放松" in goals:
        note += "选邀放松会留一个可选入口。可以邀请，不要求练习，也不说已经唱了或开始了。"
    if "缓一缓" in goals:
        note += "选缓一缓会在下方给朋友一个可选的呼吸练习入口，不擅自开始练习。"
    if _ECHO.search(text):
        note += "朋友正在纠正你。重新听清具体内容，别重复刚才那套做法。"
    if lookups and (direct or any(k in goals for k in lookups)):
        note += ("如需核实时选查天气、查新闻或查百科，查天气只写城市名，其他只写公开关键词。"
                 "选择查找时第一句台词仅填这个词，页面将等待用户确认，不加任何说明。不确定就留空，不得假称查过。")
    if not grounded and not direct:
        note += "没有联网结果。实时问题不要猜。"
    if goals == ("道别",):
        note = "朋友打算结束聊天。自然道一声晚安或再见，尊重对方想停在这里的决定。一句温柔的短话就够，别提问或开启新话题。"
    if grounded:
        note = "说清楚资料中和问题有关的事实，别反问。"
    menu = "；".join("=".join(_PURPOSES[goal]) for goal in goals)
    note += "\n这次请根据最新一句的需要，自主选择意图代号（" + menu + "）。"
    return Initiative(goals, beats, care, listening, note, tuple(sorted(avoid)))


def reading_requested(text):
    return bool(reading.proposals(text, False)[1])


_MINDREAD = re.compile(
    r"大家都(?:是|看在|看着|觉得|知道)|(?:他们|别人|对方|大家).{0,3}(?:只是|没顾上|正忙|太忙|嘴笨)|"
    r"(?:只是|可能是|无非是|是不是因为|是因为).{0,9}(?:太忙|没顾上|嘴笨|太急|来不及|太想让|怕麻烦)|"
    r"(?:他|她|别人|大家|对方).{0,4}(?:都|会|能|已经)?看在眼里")
_DISMISS = re.compile(
    r"^(?:哪有|哪里|怎么会|别急着|没必要|有啥|没啥|不委屈|根本不小气|别争了)|"
    r"(?:你|谁让你)(?:就是|只是|一直|太|这么).{0,3}(?:懂事|客气|敏感|较真|想太多)|"
    r"破事|委屈(?:咽|收|吞)|现在什么都别想|别自己硬扛")
_UNVERIFIED = re.compile(r"(?:我|帮你|刚|这边)(?:刚刚|刚才|刚|已经|特意|去|在网上|替你|帮你|上网){0,3}(?:查了|搜了|查到|搜到|看了预报)|据(?:最新|今天)报道")


def review(words, history, text, plan):
    """Flag a possible misread before it becomes speech."""
    if re.search(r"(?<!不)(?:委屈|难受|难过|伤心|焦虑|崩溃|痛苦|受伤|生气|害怕|被拒绝|被欺负)(?:了|一点)?就好(?:了)?[，。！!？?… ]", words+"。"):
        return "别肯定痛苦本身。回应对方刚才的处境，用一句朴素的关切。"
    if plan.goals == ("道别",) and (re.search("[?？]|还想|要不要",words) or "晚安" in text and "晚安" not in words):
        return "回应对方要的那句道别，直接说就好，不再提问。"
    if _UNVERIFIED.search(words) and not style.draft(text):
        return "没有联网证据。说清还没有查过，别提供实时数据。"
    if plan.choice and (plan.choice["goal"] in ("代拟","出主意","梳理") or plan.care):
        known = text + "".join(r["content"] for r in history[-10:] if r["role"]=="user")
        if plan.choice["goal"] != "缓一缓" and any(m[0] not in known for m in re.finditer(
                r"[二三四五六七八九十两百2-9][十百0-9]*(?:晚|次|张|小时|分钟|天|份|版|周|月|年)|"
                r"发了.{0,3}次|昨晚|群里发|已经发|发您了|都没回|数据源|记录在案|备份里|没合眼|手酸了",words)):
            return "没有这些数量或经过的依据。删掉具体时间、数量、未证实的细节，聚焦朋友说过的事。"
    if plan.choice and plan.choice["goal"]=="代拟" and not re.search("翻篇|原谅|和解|后悔|歉意|道歉|对不起", text) and re.search("翻篇|原谅|后悔|是我不对", words):
        return "对方没有表示已经和解、后悔或认错。只转达对方明确要说的事。"
    if plan.goals == ("代拟",) and re.search("你(?:可以说|受委屈了)|值得被|我听着|我在呢|你可以这样",words):
        return "请以发信人的身份直接对收信人说一句话，删去旁白。"
    if style.draft(text) or style.identity(text):
        return ""
    recent = [r["content"] for r in history[-8:] if r["role"] == "assistant"]
    if len(words) >= 7 and any(words in old for old in recent):
        return "刚才已经说过同样的话。回应对方新提到的那个细节，换一个角度。"
    if plan.choice and plan.choice["goal"] == "代拟" and re.search(r"喝水|喝杯|先睡|缓缓|休息|润润|深呼吸",words):
        return "对方等的是一句能直接发给当事人的原话。不要加生活建议。"
    if _MINDREAD.search(words) and not _MINDREAD.search(text):
        return "旁人怎么想我们不知道。回到朋友亲口讲的经过，别替人解释。"
    if plan.care and re.search(r"^懂事的人|谁让你|你(?:总是|就是|其实|之所以)|说明你|当成理所当然|付出.{0,6}看在眼里", words):
        return "别给对方定义性格或动机。围绕他这次亲口讲的一个小细节，表达你自己的感受。"
    if plan.care and re.search(r"(?:是不是|是否|是因为|说明).{0,7}你.{0,6}(?:不够|没做|不努力|太差|不行|有问题|不好)|你(?:做得|干得|表现得).{0,2}不够",words):
        return "别把事情归因于朋友的不足。对方说了发生什么，还没有说原因。"
    if plan.care and not re.search(r"风|雨|天气|雪|冷|热|气温", text) and re.search(
            r"吹得|风口|风大|风冷|淋雨|雨里|冒雨|下雨|雪地|大冷天|冻坏|很冷吧|天气.{0,3}冷", words):
        return "对方没有说当时的天气和周围情况，不要想象环境。只回应说过的感受。"
    if plan.care and re.search(r"(手|脚|腿|肩膀|眼睛|嗓子|背|腰)(?:一定|肯定|都|很|应该|也|有点){0,3}(?:酸|疼|痛|麻|肿|哑|抖|发冷|发软)",words):
        if not re.search("酸|疼|痛|麻|肿|哑|抖|发冷|发软",text):
            return "没有提身体感觉。只回应这件事本身和已知的感受。"
    if plan.care and re.search("手抖|声音哑|手心里全是汗|想发火|你心里最清楚|放下架子|挨冷眼",words):
        if any(x not in text for x in re.findall("手抖|声音哑|手心里全是汗|想发火|你心里最清楚|放下架子|挨冷眼",words)):
            return "只谈已知的情况，不编表情、身体反应和别人的态度。"
    if plan.goals == ("出主意", "梳理") and re.search(r"[?？]$",words) and not re.search("先|试试|比如",words):
        return "对方要的是一个可操作的建议。省去反问，直接说第一步如何做。"
    if plan.care and _DISMISS.search(words):
        return "给朋友的感受留余地。就发生的事说一句具体的体己话，不下判断，不给命令。"
    if plan.choice and plan.choice["goal"] == "倾听" and not _ASK.search(text) and re.search("你应该|建议你|不妨|你得|何不|练习一下", words):
        return "你选择先听。暂时把办法留在心里，先听听对方的意思。"
    return ""


def broken(words):
    if re.search(r"(?i)(?:\b(?:tone|words|beat|goal)\b\s*[:： ]|(?:眼神|动作|语气|神情|旁白)(?:[:：]|放缓)|[｜／]|[\u4e00-\u9fff]/[\u4e00-\u9fff])", words):
        return True
    if not words.strip() or re.search(r"[\ufffd\x00-\x08]|[\u3400-\u4dbf]{3,}|(.{2,14})\1{3,}", words):
        return True
    # A corrupted decode can walk a run of neighbouring codepoints.
    if len(words) >= 16:
        close = sum(0 < abs(ord(a) - ord(b)) < 120 for a,b in zip(words, words[1:]) if "\u4e00" <= a <= "\u9fff")
        if close > len(words)*.63:
            return True
    return False


_RECALL = re.compile(r"还记得|记不记得|记得我|我(?:之前|上次|那天|以前).{0,12}(?:提|说|讲|聊|告诉)|之前说|那件事|我说过|前几天.{0,4}(?:说|提)|聊过")
_RECALL_NO = re.compile(r"别提|不要提|不用回忆|忘掉|别记|不要记|别回忆|别翻|不要翻|不想再提")


def wants_memory(text):
    plain = direct_request(text)
    return bool(_RECALL.search(plain) and not _RECALL_NO.search(plain))


def recall(store, session, question, subject):
    """Read only earlier statements by this user in this conversation.

    An invented key is not evidence. Rank with exact character n-grams,
    favouring recent concrete matches over common conversational particles.
    Return a small window around each match, not whole notebook pages.
    """
    fillers = re.compile(r"你记得|还记得|记不记得|记得|上次|那件事|之前|说过|前几天|以前|聊过|是什么|告诉过|什么|我说|你说|那个|那个时候|关于|讲过|帮我|提过")
    def terms(value):
        return [t for t in re.split(r"[\W_我你了的呀吗呢吧是]", fillers.sub(" ", value)) if len(t)>=2]
    clues = terms(question)
    # A synonym proposed by the model may refine, never replace, the
    # user's own search terms. Do not let it look for unrelated secrets.
    pairs = {t[i:i+2] for t in clues for i in range(len(t)-1)}
    focus = {t for t in terms(subject[:36]) if t in question}
    if not pairs:
        return []
    ranked=[]
    for age,row in enumerate(reversed(store.recent_messages(session, 160)[:-1])):
        if row.get("private_topic") or row["role"]!="user" or row["content"].startswith(("查百科 · ", "查天气 · ", "查资讯 · ")):
            continue
        content=row["content"]
        hits=[(len(k),content.find(k)) for k in (pairs | focus) if k in content]
        if not hits:
            continue
        weight=sum(width-1 for width,_ in hits)
        anchor=max(hits)[1]
        excerpt=content[max(0,anchor-64):anchor+104]
        ranked.append((weight, -age, excerpt))
    return [line for _,_,line in sorted(ranked,reverse=True)[:3]]
