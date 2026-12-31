"""Invitations to the companion's little concert. No side effects from quoted
speech, tools, a diagnosis, or an inference about the user's mood."""
import re
from .utterance import direct_request

_SING = re.compile(r"唱(?:一?下|出|…|一?首|一?段|个|支|些|点|唱|歌|给|曲|下)|哼(?:一?首|一?段|个|支|点|哼|给|歌|曲|一?下)|想听(?:你|一首|首|点|个|一段)?(?:的)?(?:小?歌|小?曲)|来(?:首|段|一首|一段)(?:[^，]{0,6})(?:歌|曲)|(?:想听|听你唱|唱给我)(?:一首|一支|一段)?.{0,7}(?:歌|小曲)")
_DANCE = re.compile(r"(?:跳|来)(?:一?支|一?段|个|一?曲|一下|跳|点)?(?:[^，]{0,4})舞|跳起来|跳给我看|跟我跳|跳个舞")
_BOTH = re.compile(r"唱跳|边唱边跳|又唱又跳|连唱带跳|边跳边唱|唱着跳")
_STRETCH = re.compile(r"(?:松松|松一松|动动|放松|舒展|活动)(?:一下|下|一?会儿?|一?点|我的)?(?:肩|肩颈|身子|身体|双手)|松肩|伸个?懒腰|伸展|舒展一下|光点练习|聚光练习")
_BREAK = re.compile(r"压力(?:好|太|特别|很|有点|真|非常|越来越)?大|压力山大|撑不住|紧绷|紧张|好烦|心烦|心好累|解压|减压|释放.{0,3}压力|放松|缓(?:一缓|缓|一下)|透口气|松口气")
_WANT = re.compile(r"请|拜托|给我|我想|想听|想看|我要看|能否|能不能|可以|可不可以|陪我|帮我|带我|咱们|一起|我们来|来(?:首|段|一首|一段)|你来|让我|咱俩|不如|跟我|咱|想要|想让|来点|你能|你给|咱们")
_DENY = re.compile(r"不(?:要|想|用|许|会|能|希望)|别|不必|不能|拒绝|别再|不要再|不要给我|停止|停下|不要动|禁止|不需要|取消|不准")
_TALK = re.compile(r"听我说|只想说|不想听建议|别给建议|只想聊|先听我|安静陪|听我讲|不想听任何|不做练习")
_REPORT = re.compile(r"(?:同事|朋友|队友|同学|妈妈|爸爸|姐姐|老师|有人|对象|他|她|男友|女友).{0,5}(?:想|让|要|请|叫|给|在|说|会|刚|正|能|爱|陪|帮)|我(?:喜欢|热爱|好想去|想学|想去|想练|刚才|今天|曾经|昨天|正在|学会|刚学|终于|会|不会|能|去|在|自己|想唱|想跳)|想学|比赛|上台|演出|排练|练习唱|唱得|跳得|跳舞的|唱歌的|别人唱|别人跳|唱歌比赛|学唱|学跳|教我|怎么唱|怎么跳|歌词是|如何|为什么|上次|刚才|如果|假如|假设|你觉得|你喜欢|录音|视频里")
_ONLY = re.compile(r"^(?:澄|林涧|暖阳|你|来|再|先|就|听|我想|咱们|一起|请|让|好|也|给我|陪我|听你|看你|一下|只|帮我|能|可以|来个|来点|想看|想听|想){0,7}"
                   r"(?:唱|跳|哼|来一首|来一段|边唱边跳|合唱|松肩|舒展|伸展|放松|伸个懒腰|解压|减压|释放压力|松松肩|动动肩|活动肩|松一松肩|聚光练习|光点练习).{0,16}$")
_ASK_ONLY = re.compile(r"你(?:到底|还|也)?会(?:不?会)?(?:唱|跳|哼)|能做什么|有什么|支持|可以做什么|都有哪些|会哪些|会什么|能唱什么")
_ADULT = re.compile(r"脱衣|脱光|裸体|裸露|光着|撩人|色情|挑逗|艳舞|性暗示|性爱|脱掉|情趣|性感|擦边|诱惑|露出|成人舞|十八禁|18禁")
_NAMES = {"cheng": "窗台", "lin": "旧天线", "nuan": "晴天口袋"}
_ABOUT = re.compile(r"(?:你|能|会|想听).{0,7}(?:唱哪些|唱哪首|唱什么|什么歌|会哪些歌)|歌单|曲目|谁唱的|唱的是什么|歌名|歌叫|这首.{0,5}(?:歌|曲)|这段音乐")
_PIECES = {"cheng":"澄的《窗台》有晚风、窗台和做梦的小猫",
           "lin":"林涧的《旧天线》写的是雨夜、灯火和收音机",
           "nuan":"暖阳的《晴天口袋》里有云朵、浪花、口袋里的小太阳"}


def about(text, persona):
    plain = direct_request(text)
    if persona not in _NAMES or not (re.search("歌曲|音乐|专辑|听歌|唱|歌单|舞步|跳舞", plain)
            or _ABOUT.search(plain) or any("《"+name+"》" in text for name in _NAMES.values())):
        return ""
    return ("本机目前可以表演的三首原创短歌分别是" + "，".join(_PIECES.values()) +
            f"。你会唱《{_NAMES[persona]}》，能独唱、单独跳舞或边唱边跳。舞和演唱也可从「松口气」选择。"
            "只把这些信息用在询问你们的歌或表演时。不要编歌名、歌手或声称正在播放。")


def requested(text, persona):
    """Return a single direct choice, or a non-playing menu. Pure queries
    about the feature should never start sound."""
    plain = direct_request(text)
    if not plain or len(plain)>150 or _ADULT.search(text) or _TALK.search(plain):
        return ""
    if re.search(r"只用文字|打字回答|只打字|文字回复|只发文字",plain):
        return ""
    if _ABOUT.search(plain) and not re.search("给我唱|请唱|陪我唱|想听你唱", plain):
        return ""
    wishes = set()
    for part in re.split(r"[，；、]", plain):
        if not part or _DENY.search(re.sub(r"能不能|可不可以", "", part)) or _REPORT.search(part):
            continue
        named = (re.search(r"唱(?:一?下|首|一?首)?(?:…|窗台|旧天线|晴天口袋)", part)
                 or re.search(r"想听(?:…|窗台|旧天线|晴天口袋)", part))
        song = _SING.search(part) or named
        dance = _DANCE.search(part)
        both = _BOTH.search(part)
        stretch = _STRETCH.search(part)
        if _ASK_ONLY.search(part) and (song or dance or both or stretch or "放松" in part):
            return "menu"
        if not (_WANT.search(part) or _ONLY.fullmatch(part)):
            continue
        if both or song and dance:
            wishes.add("both")
        elif song:
            # A requested title outside the original repertoire gets a
            # choice, never an unrelated track passed off as the request.
            title = re.search(r"《([^》]+)》",text)
            if (title and title[1]!=_NAMES.get(persona) or
                    any(s in part and s!=_NAMES.get(persona) for s in _NAMES.values())):
                return "menu"
            wishes.add("sing")
        elif dance:
            wishes.add("dance")
        elif stretch:
            wishes.add("release")
        elif _BREAK.search(part):
            wishes.add("menu")
    if "both" in wishes or {"sing","dance"}<=wishes:
        return "both"
    return next((k for k in ("release","dance","sing","menu") if k in wishes), "")


def open_ended(text):
    """Separate a request for help from a request for a particular song."""
    plain = direct_request(text)
    return bool(_BREAK.search(plain) and not re.search(r"唱|跳|哼|歌|曲",plain))


def replay(text, moment, actor):
    if not isinstance(moment, dict) or moment.get("owner") != actor:
        return ""
    mode = moment.get("piece")
    if mode not in ("sing", "dance", "both", "release"):
        return ""
    if re.fullmatch(r"(?:请你?|可以|能不能)?(?:再来一次|再来一遍|再放一遍|再来一首|再来一段|重复一遍|再来|重播)(?:呀|好吗|吧|嘛)?[，？!！。?]*",direct_request(text)):
        return mode
    return ""


def recollect(text, moment, actor):
    """A browser report is evidence of playback, never of the listener's state."""
    if not isinstance(moment, dict) or moment.get("owner") != actor or actor not in _NAMES:
        return ""
    mode=moment.get("piece")
    if mode not in ("sing","dance","both","release"):
        return ""
    if not re.search("刚才|刚刚|那首|这首|你唱的|那段舞|这段舞|什么歌|歌名", direct_request(text)):
        return ""
    if not re.search("哪|叫|名字|什么|歌名|曲名|标题", direct_request(text)):
        return ""
    if mode=="release":
        return "刚才是放松肩膀的小练习，没有放歌。"
    if mode=="dance":
        return f"刚才伴舞的是《{_NAMES[actor]}》的器乐版。"
    return f"刚才唱的是《{_NAMES[actor]}》。"


def can_suggest(text):
    plain=direct_request(text)
    return bool(_BREAK.search(plain) and not (_DENY.search(plain) or _TALK.search(plain)
                or _ADULT.search(plain) or re.search("离世|去世|分手|丧失|亡故|性侵|骚扰|受虐|死了", plain)))


def check_invitation(words):
    if re.search(r"怎么了|是不是|具体.{0,5}(?:说|讲)|发生了什么|为什么|哪件事|哪里|什么原因",words):
        return "对方明确想先放松一下。别问原因，留意对方说过的经历，给出一个很轻的邀请。"
    if not re.search(r"肩|舒展|松松|听歌|唱|个曲|首歌|音乐|放松|活动|歇|喘口气|缓一缓|动一动|跳支舞|安静一会", words):
        return "给一个现在可做的小选择，例如一起松肩或听一首短歌，不要强行开始。"
    return ""
