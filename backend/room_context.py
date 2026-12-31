"""Short-lived observations of the rendered world. Client-supplied codes only."""
import re

from .performance import serious
from .utterance import direct_request

ROOMS = {
    "lamp": "暖灯书房。窗台有只睡觉的橘猫，叫麦芽。桌上是带山茶花纹的台灯、玉色拉坠、山茶图鉴和一杯热茶，书架上有纸鹤、双镜头相机，窗外山城的晚霞。",
    "rain": "雨夜窗边。窗台上有一盏纸灯、绣球花、茶和一台老收音机。收音机没有人声节目。纸灯上方、玻璃窗内侧挂着干燥的白布晴天娃娃，系着红绳和小铜铃。雨滴滑过玻璃。河道对面有木制店铺和灯笼，远处有一座亮着橙色灯光的港塔。",
    "sunset": "黄昏海边，木桩边有滨旋花，桩上系着一只包着网绳、映着晚霞的青色玻璃浮球。远处有海边铁路、红白灯塔和小渔港，海浪在拍岸。",
    "morning": "清晨湖畔的木廊，玻璃风铃上有橙红色金鱼图案，下面挂着青色纸签。紫藤，雏菊和横跨湖面的朱桥。远岸有一座茶室，水里有锦鲤。",
}

_CONTACT = {"five": "刚才你们在画面里击了掌。",
            "fist": "刚才你们在画面里碰了下拳。",
            "hold": "刚才对方按住了画面里你伸出的手。",
            "hug": "刚才对方回应了你在画面里张开的双臂。",
            "bell": "对方轻轻拨了一下画面里的玻璃风铃。",
            "radio": "对方刚给画面里窗台上的老收音机调过台。",
            "pebble": "对方刚在画面里的海面上打了个水漂。",
            "cat": "对方刚在画面里摸过打瞌睡的橘猫麦芽。",
            "lamp": "对方刚刚拉动过桌上台灯的拉坠。",
            "teru": "对方刚拨了拨窗边晴天娃娃的小铜铃。",
            "float": "对方刚碰过木桩上的玻璃浮球。",
            "jasmine": "对方刚点了你头发上的茉莉花簪。",
            "rim": "对方刚点了你的眼镜框。",
            "charm": "对方刚点了发带上会晃动的星星吊坠。",
            "hair": "对方刚点了你的头发。", "crown": "对方刚摸了一下你的头顶。",
            "cheek": "对方碰了碰你的脸颊。", "nose": "对方点了点你的鼻尖。",
            "eye": "对方刚点了你眼睛附近。", "hand": "对方刚碰了你的手。",
            "shoulder": "对方刚拍了拍你的肩。", "arm": "对方碰了下你的胳膊。",
            "knee": "对方刚点了你的膝盖。", "foot": "对方碰了碰你的鞋子。"}
_PASSING = {"train": ("sunset", "电车正在穿过铁路桥。"),
            "boat": ("sunset", "渔船在灯塔这一侧驶过。"),
            "launch": ("rain", "挂着灯的渡船正从窗外经过。"),
            "lightning": ("rain", "远处刚刚有闪电。"),
            "gust": ("morning", "风正把风铃下的纸条吹起。")}


_GLANCES = {
    "lamp": {"cat": "窗台上那只橘猫麦芽", "lamp": "桌边的台灯"},
    "rain": {"teru": "屋里挂着的晴天娃娃", "radio": "窗台上的老收音机", "tower": "远处的港塔",
             "launch": "窗外驶过的渡船", "lightning": "一道远处的闪电"},
    "morning": {"bell": "檐下的玻璃风铃", "carp": "湖里的锦鲤"},
    "sunset": {"float": "木桩上的玻璃浮球", "beacon": "红白相间的灯塔", "boat": "海面的渔船",
               "train": "桥上的电车", "shore": "岸边的海浪", "pebble": "水漂溅起的水花"},
}
# A hand that was held out and an accepted invitation are different events.
_MOTION = {
    "offer_five": "把一只手举起来等对方击掌", "offer_fist": "伸出拳头等对方碰拳",
    "offer_hold": "掌心向上伸出手", "offer_hug": "张开双臂，做了个邀请拥抱的动作",
    "acted_wave": "挥了挥手", "acted_nod": "点了点头", "acted_bow": "欠身鞠躬",
    "fold": "拢了拢双臂", "lean": "把手搭在衣襟上", "tuck": "拢了拢耳边的头发",
    "sweep": "伸手理了理头发", "knuckle": "活动了一下手指", "cuffs": "理了一下袖子",
    "hem": "理了理衣角", "muse": "手抬到了下巴边", "pause": "手抬到了下巴边",
    "sleeveCheck": "轻轻抚了抚袖子", "warm": "搓了搓袖子", "button": "理了理衣襟",
    "zip": "碰了碰拉链", "collar": "手扶在衣领边", "lace": "把两手交握到一起",
    "wait": "手放在胸前", "turnPalm": "摊开手掌", "twirl": "绕了一下发梢",
    "explain": "抬手比划了一下", "answer": "轻轻翻了一下手掌", "share": "摊开手来",
}
_MOTION.update({"beat_" + key: value for key, value in {
    "侧耳":"偏了一下头", "颔首":"点了点头", "垂眸":"垂了一下眼睛", "托腮":"把手抬到了下巴旁",
    "思量":"停了一下，移开了一点视线", "摆手":"轻轻摆了下手", "掌心":"摊了一下手掌",
    "对照":"用手比画了一下", "轻按心口":"把手放到胸前", "合掌":"把两手靠在了一起",
    "舒肩":"放松了一下肩膀", "眼亮":"抬了抬眼睛", "小欢呼":"做了个小小的欢呼动作",
}.items()})
_PERSONAL_BEATS = {
    "cheng": {"beat_捻衣角": "捻了捻衣角", "beat_拢发": "拢了拢头发"},
    "lin": {"beat_推镜": "推了下眼镜", "beat_理袖口": "理了一下袖口"},
    "nuan": {"beat_打拍子": "用手打了下拍子", "beat_抚星坠": "拨了拨发带上的星星坠子"},
}
_PERSONAL = {
    "cheng": ("pin", "扶了扶头发上的茉莉花簪"),
    "lin": ("nudge", "推了一下眼镜"),
    "nuan": ("tinkle", "拨了拨发带上的星星坠子"),
}
_LOOK_QUESTION = re.compile(
    r"(?:你|刚才|刚刚|刚|方才|现在).{0,9}(?:看哪|看向哪|看什么|看啥|看到了什么|看见了什么|"
    r"盯着|望着|往哪看|看的是|看了什么|转头|扭头|侧头|看谁|看着谁|在瞧|在望)"
)
_MOVE_QUESTION = re.compile(
    r"(?:你|刚才|刚刚|刚|现在|方才).{0,9}(?:在?做了?什么|在干嘛|在干什么|在干啥|"
    r"小动作|什么动作|手在|伸手|抬手|抬了|摆弄|弄什么|摸什么|碰了什么|刚刚做了啥)"
)


def question(text):
    direct = direct_request(text)
    if _LOOK_QUESTION.search(direct):
        return "gaze"
    if _MOVE_QUESTION.search(direct) and not re.search("我(?:刚刚|刚才|刚|之前|现在)?(?:摸|碰|点|抱|戳)", direct):
        return "movement"
    return ""


def mentions_subject(scene, text):
    return any(re.search(pattern, text) for pattern in _SUBJECTS.get(scene, {}).values())


def sensory_hint(scene, moment, persona="", query=""):
    if not isinstance(moment, dict):
        return ""
    contact, passing = moment.get("touch"), moment.get("passing")
    hints = []
    ask = question(query)
    gaze = moment.get("gaze")
    move = moment.get("movement")
    if ask == "gaze":
        item = _GLANCES.get(scene, {}).get(gaze) if isinstance(gaze, str) else None
        return "你刚才看向了" + item + "。" if item else "没有留下刚才看向哪里的记录。"
    if ask == "movement" and isinstance(move, str):
        personal, description = _PERSONAL.get(persona, (None, ""))
        action = description if move == personal else _MOTION.get(move) or _PERSONAL_BEATS.get(persona, {}).get(move)
        if action:
            return "你刚在画面里" + action + "。"
        if move.startswith("met_") and move[4:] in {"five", "hold", "hug", "fist"}:
            return _CONTACT[move[4:]]
    if (isinstance(contact, str) and contact in _CONTACT
            and _PROP_ROOMS.get(contact, scene) == scene):
        hints.append(_CONTACT[contact])
    if ask == "movement" and not hints:
        return "画面里没有记录到刚才的动作。"
    if isinstance(passing, str) and passing in _PASSING and _PASSING[passing][0] == scene:
        hints.append(_PASSING[passing][1])
    if scene == "lamp" and (not query or contact == "lamp" or re.search("灯|亮|暗|光线|照明", query)):
        if moment.get("lamp") == "dim":
            hints.append("画面里的台灯现在调暗了，仍然亮着。")
        if moment.get("lamp") == "bright":
            hints.append("画面里的台灯现在开在明亮的一档。")
    if moment.get("ambience") is False and (not query or re.search("听|声音|环境音|音乐|收音机|铃", query)):
        hints.append("环境声关闭了。")
    return "".join(hints)


# A line may briefly direct the actor's attention towards a visible detail.
# Names are local to the room. Moving objects need a fresh witness as well.
_SUBJECTS = {
    "lamp": {"cat": r"麦芽|橘猫|那只猫|窗(?:边|台上)的猫|小猫", "lamp": r"台灯|桌上的灯|灯罩|灯绳|拉坠|山茶灯"},
    "rain": {"teru": r"晴天娃娃|白色的小人|小铜铃", "radio": r"收音机|换台|调台", "tower": r"港塔|那座塔|远处的塔",
             "launch": r"渡船|那艘船|小船"},
    "sunset": {"float": r"玻璃球|浮球|玻璃浮子", "beacon": r"灯塔", "shore": r"水漂|岸边的浪|海浪|浪花|潮水",
               "boat": r"渔船|那艘船|小船", "train": r"火车|列车|电车"},
    "morning": {"bell": r"风铃|纸签|金鱼图案|金鱼铃", "carp": r"锦鲤|小鱼|湖里的鱼"},
}


_PROP_ROOMS = {"cat":"lamp", "lamp":"lamp", "radio":"rain", "teru":"rain",
               "bell":"morning", "pebble":"sunset", "float":"sunset"}
_BROWSE = re.compile(
    r"带我(?:去|来|一起)?(?:看一?看?|瞧一?瞧?|逛一?逛?)|让我也?(?:看看|瞧瞧)|给我指一?指|镜头.{0,6}(?:移到|靠近|对准)"
)
_PREFERENCE = re.compile(
    r"你.{0,7}(?:最?喜欢|想给我看|想带我看|想让我看|想看|想介绍).{0,8}(?:这里|这儿|画面|房间|眼前|场景|哪一?处|哪个角落|什么景色)"
    r"|(?:这儿|房间|这里|这边|这个场景|眼前|画面里).{0,8}你.{0,6}(?:喜欢|想看|想带我看|想给我看)"
)
_ELSEWHERE = re.compile(r"别看|不想看|不要|不用|不许|别带|先别|别动|别调|不准|没看到|看不到|上次|以前|去年的|我家|我养的|现实|我屋|我的房间|我房间|我卧室|我床头|假如|如果|要是")
_WINDOW = re.compile(r"角落|细节|这里|画面|房间|身后|窗台|窗外|这儿|眼前|旁边|你.{0,5}(?:喜欢|想看|选的)")


def invitation_to_look(scene, text):
    direct = direct_request(text)
    if not isinstance(scene,str) or scene not in _SUBJECTS or _ELSEWHERE.search(direct) or serious(text):
        return ""
    tour = _BROWSE.search(direct) and (mentions_subject(scene, direct) or _WINDOW.search(direct))
    if tour:
        return "show"
    return "choose" if _PREFERENCE.search(direct) else ""


def reading_light(scene, user, moment):
    """Only the virtual reading lamp, in an already loaded study."""
    if (scene != "lamp" or not isinstance(moment,dict) or
            moment.get("lamp") not in ("dim","bright") or serious(user)):
        return ""
    direct = direct_request(user)
    if re.search("以前|现实|我屋|我的?房间|我卧室|我床头|如果|要是|假如|还是算了|别调|不想调|不许调",direct):
        return ""
    choices = set()
    for clause in re.split(r"[，。!?！？]",direct):
        if "灯" not in clause:
            continue
        # A request to keep quiet in a separate clause must not cancel
        # the action. A question about a past action never triggers one.
        if (_ELSEWHERE.search(clause) or
                re.search("别|没|不能|不想|不需要|不是|刚刚|刚才|为什么|怎么调|了吗|了没",clause.replace("能不能",""))):
            return ""
        clean = re.sub(r"^(?:澄|暖阳|林涧)?(?:请问|请你|请|麻烦你?|能不能|你能|可以|能|可不可以|帮我|给我|替我|你帮我|你把|你|为我){0,5}", "", clause)
        clean = re.sub(r"(?:画面里|桌上|这盏|那盏|屋里|书房里?|你的|这边)的?", "", clean)
        ask = re.match(r"(?:再)?(?:把|让)?台?灯光?(?:调|弄|再|拨|稍微|变|开|拉|给我|更){1,4}(暗|亮|柔和)"
                       r"|(?:稍微|再)?调(暗|亮)(?:点|一点|些|一下|一些)?台?灯",clean)
        if ask:
            choices.add("bright" if "亮" in ask.groups() else "dim")
    return choices.pop() if len(choices)==1 else ""


def shared_subject(scene, user, words, moment):
    direct = direct_request(user)
    if (not isinstance(scene, str) or scene not in _SUBJECTS or not direct
            or serious(user) or serious(words) or _ELSEWHERE.search(direct)):
        return None
    now = moment if isinstance(moment, dict) else {}
    ask = invitation_to_look(scene, user)
    named = mentions_subject(scene,direct)
    # The speaker may point out a detail first when explicitly invited.
    # Choose the first grounded item in the spoken line, never a guessed target.
    matches = []
    for key, term in _SUBJECTS[scene].items():
        if key in _PASSING and now.get("passing") != key:
            continue
        spoken = re.search(term, words)
        requested = re.search(term, direct)
        both = requested and (spoken or re.search(
            r"(?:看看|你看|看一眼|望向|快看|瞧|注意到|听听|留意|我们一起看)", direct))
        if both or (now.get("touch") == key and spoken) or (ask and (requested or (not named and spoken))):
            if ask and named and not requested:
                continue
            matches.append((spoken.start() if spoken else len(words),key))
    if not matches:
        return None
    subject = {"place": scene, "name": min(matches)[1]}
    if ask == "show":
        subject["tour"] = True
    return subject



# Only anchors shared by the prompt and the real scene are eligible. A
# choice is determined by the speaker, never by arbitrary model coordinates.
_SIGHTS = {
    "lamp": ("这盏台灯","山茶花纹在一层层褶子上，下面挂着玉色拉坠"),
    "cat": ("橘猫麦芽","麦芽是橘猫的名字。它蜷在窗台的深蓝坐垫上，尾巴绕到了爪子前面"),
    "teru": ("晴天娃娃","白布娃娃挂在玻璃内侧，红绳下面是一颗小铜铃"),
    "radio": ("老收音机","窗台上小小的一台，旁边挨着蓝紫色绣球花"),
    "tower": ("窗外的港塔","橙色的塔影落在深蓝的河面上"),
    "beacon": ("远处的灯塔","灯塔红白相间，旁边就是落日"),
    "float": ("玻璃浮球","青色玻璃上缠着网绳，里面映着晚霞"),
    "shore": ("岸边的海浪","浪尖有层白沫，波纹里泛着夕阳的颜色"),
    "bell": ("玻璃风铃","有一尾橙红的金鱼图案，下面挂着青色纸签"),
    "carp": ("湖里的锦鲤","尾鳍在水下摆动，背上有红白相间的斑纹"),
}
_FAVOURITES = {
    "cheng": {"lamp":("cat","lamp"), "rain":("teru","radio"),
              "sunset":("shore","beacon"), "morning":("bell","carp")},
    "lin": {"lamp":("lamp","cat"), "rain":("tower","radio"),
            "sunset":("beacon","float"), "morning":("carp","bell")},
    "nuan": {"lamp":("cat","lamp"), "rain":("teru","tower"),
             "sunset":("float","shore"), "morning":("bell","carp")},
}


def viewing_choices(scene, text, persona, history):
    if not invitation_to_look(scene,text):
        return ()
    direct = direct_request(text)
    named = tuple(k for k,term in _SUBJECTS[scene].items() if re.search(term,direct))
    if named:
        return tuple(_SIGHTS[k] for k in named if k in _SIGHTS)
    keys = _FAVOURITES.get(persona,_FAVOURITES["cheng"])[scene]
    if scene == "lamp":
        recent = "".join(item["content"] for item in history[-10:] if item["role"]=="user")
        if re.search("失去|生病|不在了|死了|去世|离世|过世|走丢|失踪|走了",recent) and "猫" in recent:
            keys = ("lamp",)
    if re.search("刚才|刚刚|那个|那一",direct):
        last = next((r["content"] for r in reversed(history) if r["role"]=="assistant"),"")
        previous = tuple(k for k in keys if re.search(_SUBJECTS[scene][k],last))
        if previous:
            keys=previous
    return tuple(_SIGHTS[k] for k in keys)


def viewing_note(choices):
    visible = "。".join(title+"，"+details for title,details in choices)
    return ("对方请你挑一处画面里的细节。在选项中选出一项作为 subject。"
            "只写一行，words 直接说出选中物件的名字和你喜欢它的一个具体细节。"
            "像挨着朋友说话，不提镜头。只用这里明确列出的细节，别添加声音或其他物件。"
            "可选的有"+visible+"。")


def name_sight(choices,selected,line):
    """Pronouns in a spoken line still need a concrete visual antecedent."""
    if not choices or not line:
        return line
    if not isinstance(selected,str) or selected not in {title for title,_ in choices}:
        return ""
    for key,(title,_) in _SIGHTS.items():
        scene = next(p for p,items in _SUBJECTS.items() if key in items)
        if re.search(_SUBJECTS[scene][key],line):
            return line if title == selected else ""
    return selected+"。"+line

# A direct question about the last rendered frame has a single, knowable
# answer. Do not make the language model guess, or let a generated sentence
# retroactively complete a touch the viewer never accepted.
_RECALL_MODE = re.compile(
    r"^(?:(?:这一?句|这一?次|这条)?(?:只用文字(?:回答|回复)?|文字就好|只发文字|打字回复|"
    r"恢复语音|正常聊吧?|只用一句话?|只回一句|用语音回答|用语音说))$"
)
_WHERE_LOOKING = re.compile(r"(?:你)?(?:刚刚|刚才|刚|方才|现在)?(?:你)?(?:转头|扭头|侧头)?"
                            r"(?:在?看(?:着|的|了|向|见|到)?|在?望着|在?盯着|在?瞧)(?:什么|谁|哪里|哪边|哪儿|啥)")
_WHAT_DOING = re.compile(r"(?:你)?(?:刚刚|刚才|刚|方才|现在)?(?:你)?(?:的手|手)?"
                         r"(?:在?干(?:什么|嘛|啥)|在?做(?:了|的)?(?:什么|啥)(?:小?动作)?|"
                         r"做的是?什么(?:小?动作)?|在?摆弄什么|在?摸什么)")
_WHAT_TOUCHED = re.compile(r"(?:我(?:刚刚|刚才|刚|方才)?|(?:刚刚|刚才|刚|方才)我)(?:在)?"
                           r"(?:摸|点|碰|拍|戳|按)(?:到|过|了|的是|到的|到的是|的是哪)?(?:你|的)?"
                           r"(?:什么|谁|哪儿|哪里|哪边|哪个部位|哪个地方|什么地方)")


def observation(scene, moment, persona, text):
    """Report only allowlisted, current-room events on a plain replay request."""
    if not isinstance(moment,dict) or not isinstance(scene,str) or scene not in _GLANCES:
        return ""
    if len(text)>72 or re.search("[“「‘『《\"]",text):
        return ""
    clauses=[p for p in re.split("[，,。.!！?？~～、]",direct_request(text))
             if p and not _RECALL_MODE.fullmatch(p)]
    if len(clauses)!=1:
        return ""
    query=clauses[0].rstrip("呀呢吗啊啦哦吧")
    if _WHERE_LOOKING.fullmatch(query):
        gaze=moment.get("gaze")
        item=_GLANCES[scene].get(gaze) if isinstance(gaze,str) else None
        return "我刚才在看"+item+"。" if item else "刚才看的方向，我记不准了。"
    met={"five":"刚才我们击了个掌。","fist":"刚才我们碰了下拳。",
         "hold":"刚才你按住了我伸出来的手。","hug":"刚才咱们隔着屏幕抱了一下。"}
    asking_move=_WHAT_DOING.fullmatch(query)
    asking_touch=_WHAT_TOUCHED.fullmatch(query)
    if not (asking_move or asking_touch):
        return ""
    if asking_move:
        move=moment.get("movement")
        if isinstance(move,str):
            personal,detail=_PERSONAL.get(persona,(None,""))
            action=detail if personal==move else _MOTION.get(move) or _PERSONAL_BEATS.get(persona, {}).get(move)
            if action:
                return "我刚才"+action.replace("对方","你")+"。"
            if move.startswith("met_") and move[4:] in met:
                return met[move[4:]]
    touch=moment.get("touch")
    if isinstance(touch,str):
        if touch in met:
            return met[touch]
        if asking_touch and touch in _CONTACT and _PROP_ROOMS.get(touch,scene)==scene:
            if {"jasmine":"cheng","rim":"lin","charm":"nuan"}.get(touch,persona)==persona:
                return _CONTACT[touch].replace("你","我").replace("对方","你").replace("画面里的","").replace("在画面里","")
    return "刚才那个动作，我记不太准了。"

