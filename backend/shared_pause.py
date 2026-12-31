"""User-chosen words for quiet company, stored in ordinary notebook cards.

Only complete, literal phrases can trigger them. A card is incapable of
running tools, changing volume, enabling a microphone or producing speech.
"""
import re

_PLACES = {
    "sunset": ("在海边安静待一会儿", "beacon", r"(?:(?:黄昏)?海边|海面|海浪|大海|落日|夕阳|海)"),
    "rain": ("在窗边安静听雨", "tower", r"(?:雨夜窗边|雨夜|雨声|雨|窗边)"),
    "morning": ("在湖畔安静待一会儿", "bell", r"(?:(?:清晨)?湖畔|湖边|湖面|看鱼|湖|风铃)"),
    "lamp": ("在书房安静坐一会儿", "cat", r"(?:暖灯书房|书房|麦芽|小猫|橘猫)"),
}
_PREFIX = "约定·"
_WORDS = r"[\u3400-\u9fffA-Za-z]{2,14}"
_RAW = re.compile(r"^" + _WORDS + r"[。！!，,、~～…．.]*$")
_EXPLICIT = re.compile(
    r"^(?:请你?|帮我|麻烦你)?(?:记住|记一下|记下来|记好|记得|我们约定好?)[，,。:： ]*"
    r"(?:以后|下次|今后|只要|当|每次|如果)*我(?:对你|跟你)?(?:说到|说出|说|发|打出)[，,：: ]*"
    r"(?:(?:[“「‘『《\"'])(" + _WORDS + r")(?:[”」’』》\"'])|(" + _WORDS + r"?)"
    r"(?=(?:的时候|时|[。，,]|你就|就陪|就带|就去)))"
    r"(?:的时候|时|了)?[，,。 ]*(.{2,54})$"
)
_QUIET = re.compile(r"(?:安静|静静|默默|不出声|不说话|别说|不要说|不用说|不必说|不回答|不用回答|别回答|别回复|点点头|沉默)")
_ACTION = re.compile(r"^(?:(?:那|就|你|请|再|先|让我们|一起|可以|悄悄|静静地?|安静地?|默默地?|陪我|我们|带我|我想|帮我|能不能|想要|想|去|到|换到|回|回到|切到|切换到|坐在|待在|在|看一?看|听一?听|看|听|去看|去听|会儿?|一下|一会儿?)){1,13}$")


def destination(text):
    """A direct invitation clause. Ignore reports, denials and quoted scenes."""
    for clause in re.split(r"[，,。；;！!]", re.sub(r"\s+", "", text)):
        if not clause or re.search(r"不要|别去|别带|不去|不想|不要去|并非|不让|取消|不必|不用", clause):
            continue
        for place, (_, _, subject) in _PLACES.items():
            match = re.search(subject, clause)
            if not match or match.start() > 25:
                continue
            prefix, tail = clause[:match.start()], clause[match.end():]
            if (re.search("陪我|带我|我们|一起|我想|换到|切换到|切到|回到", prefix)
                    and _ACTION.fullmatch(prefix)
                    and re.fullmatch(r"(?:[呀啊吧好吗嘛呢？?~～…]|安静地?|静静地?|听雨|看海|看夕阳|坐|待|呆|一?会儿?|一?下|好不好|可以吗|就好)*", tail)):
                return place
    return ""


def save_request(text):
    match = _EXPLICIT.fullmatch(re.sub(r"\s+", "", text))
    if not match:
        return None
    phrase, action = match[1] or match[2], match[3]
    if re.search(r"密码|密钥|身份|账号|验证|救命|紧急", phrase) or not _QUIET.search(action):
        return None
    room = destination(action)
    if not room:
        return None
    return {"key": _PREFIX + phrase, "value": _PLACES[room][0]}


def resolve(memory, session, text):
    direct = re.sub(r"\s+", "", text)
    if not _RAW.fullmatch(direct):
        return ""
    token = re.match(_WORDS, direct)[0]
    stored = memory.fact_value(session, _PREFIX + token)
    return next((room for room, (message, *_) in _PLACES.items() if stored == message), "")


def look_at(room):
    return {"place": room, "name": _PLACES[room][1]}

