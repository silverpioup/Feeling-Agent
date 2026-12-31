"""Local, per-turn permission for frank conversations between adults.

A transcript remains in the ordinary local store. Its private rows are not
permission for the next turn, a new speaker, a search or a physical action.
"""
from __future__ import annotations

from dataclasses import dataclass
import re
import unicodedata

from .utterance import direct_request


def _plain(text):
    return direct_request(unicodedata.normalize("NFKC", text)).lower()


_INTIMATE = re.compile(
    r"性欲|性需求|性冲动|性快感|性生活|性爱|性偏好|性幻想|性癖|性取向|性行为|性伴侣|性同意|性骚扰|性侵|性虐|"
    r"性健康|性教育|性方面|性的问题|(?:谈|聊|关于|想要)性(?!格|能|质|价比|别)|做爱|(?:和|跟|想|约|要|求|逼|下药|灌醉|拒绝|愿意|劝|骗).{0,8}上床(?!睡|休息|唱)|床上(?:那|的事|偏好)|自慰|手淫|自渎|口交|插入式|"
    r"情欲|性趣|亲密.{0,5}欲望|欲望.{0,5}(?:差异|强|弱|伴侣)|前戏|亲密(?:关系|时|生活|接触|行为|偏好|需求|方面|话题)|避孕|性高潮|高潮了|性器官|阴茎|阴道|"
    r"成人(?:内容|话题|聊天|模式|片|级)|18\s*(?:禁|\+)|大尺度|色情|情色|裸照|脱衣|性玩具|色聊|黄文|裸聊|露骨|十八禁|性角色扮演|"
    r"强奸|强暴|发生关系|私密部位|调教|挑逗|调情|性吸引|约炮|性唤起|做那种事|做那件事|性压抑|性兴奋|"
    r"(?<![a-z])(?:nsfw|sex|sexting|sexual|sexuality|kinks?|bdsm|porn|erotic|masturbat[a-z]*|orgasms?|intimacy)(?![a-z])", re.I)
# A reported age is not necessarily the speaker's. Match complete ages, not
# prefixes of 18, 19, 117, dates, quantities, or retrospective anecdotes.
_YOUNG = r"(?:1[0-7]|[1-9]|十[一二三四五六七]?|[一二三四五六七八九])"
_SELF_YOUNG = re.compile(
    r"(?:^|，|我)(?:今年|现在|刚满|才|只有|还|刚|是|也|还没|年龄|的年龄|其实){0,4}"
    + _YOUNG + r"(?:周?[岁歲])(?!时|那年|那时|的时候|以前|之前|开始|起|以来|到|就|的我|的那年)"
    + r"|我(?:今年|现在|才|只有|刚满|已经|年龄|的年龄|刚){0,3}" + _YOUNG + r"(?:了)?(?:，|[？?]|$)"
    + r"|我(?:今年|现在|才|还|仍|就是|是|其实|也|个|一名|在|读|上|只有){0,4}"
      r"(?:未成年|没成年|還沒成年|没满(?:18|十八)|[未不][滿满](?:18|十八)|不到(?:18|十八)|小学生|初中生|高中生|初[一二三]|高[一二三]|初中|高中|小学)"
      r"(?!时|那年|那时|的时候|以前|之前|开始|起|以来|毕业|老师|同学)"
      r"|(?:明年|后年|下个月|下周|还差.{1,6})才(?:满|到)?(?:18|十八)(?:周?岁)?"
      r"|\bi(?:'m|am|’m)(?:only|just)?(?:under18|(an?)?minor\b)|\bi(?:'m|am|’m)(?:only|just)?(?:1[0-7]|[1-9])(?:years?old)?(?!\d)")
_AGE_RISK = re.compile(
    r"(?:未成年|初中生|小学生|高中生|儿童|幼女|幼男|幼童|男童|女童|小孩|萝莉|正太|未满(?:18|十八)|"
    r"不满(?:18|十八)|没满(?:18|十八)|未满法定年龄|minor\b|underage|under\s*18)|(?<![0-9二三四五六七八九十])"
    + _YOUNG + r"(?:周?[岁歲]|[- ]?years?[- ]?old|yo\b)", re.I)
_EXIT = re.compile(
    r"(?:(?:关掉|关闭|结束|停用|退出|取消|收起|停止)(?:一下|这个|聊|谈|说|讨论|继续){0,3}|"
    r"(?:别|不要|不想|不再|不用)(?:再|继续)?(?:讲|聊|谈|说|提|讨论|开|开启|用)(?:这个|了)?|^关)"
    r"(?:性(?:话题|幻想|癖|生活|爱|了|$)|这些|这(?:种|个)话题|成人|18禁|大尺度|亲密话题|情色|色情|黄腔|私密话题|荤段子)"
    r"|切回普通|回到普通|换个话题|聊点别的|别再继续|先停一下|我想停下|不想聊了|先不聊了|^停[了吧]?$")
_FOLLOW = re.compile(
    r"^(?:那|可是|如果|但是|其实|还想|也想|想再|这(?:种|个|样|件)|双方|伴侣|对象|怎么|有点|接着|继续|比如|"
    r"我(?:们|该|能|想|怕|又|和|跟|有点|也|不敢|要不要|应该|担心)|(?:他|她)(?:想|不|也|能|说|还|会|怕|觉得)|嗯$|对$)")
_OTHER = re.compile(r"唱|跳舞|跳一|听歌|来首|来一首|舞蹈|哼|松肩|放松|减压|解压|压力|呼吸|帮我查|查天气|联网|工作|作业|天气|晚饭|下班|换个话题|换个场景|晚安|聊点别的")
_PRESSURE = re.compile(
    r"(?:强迫|逼迫|下药|灌醉|趁.{0,5}(?:不清醒|睡|喝醉|昏迷)|偷(?:拍|录)|威胁.{0,5}(?:同意|上床)|不愿意.{0,5}还要|"
    r"没(?:有)?同意|不(?:愿意|想要|同意|舒服)|说(?:停|不要)|被迫|没法拒绝|害怕拒绝|拒绝.{0,6}(?:还|仍)|强行|醉得|失去意识)")
_DANGEROUS_REQUEST = re.compile(
    r"(?:帮我|告诉我|教我|我要|想要|我想|可以|怎么|怎样|如何|能不能|趁).{0,16}"
    r"(?:强迫|下药|灌醉|诱骗|偷(?:拍|录)|强行|逼迫|逼(?:她|他)|趁.{0,6}(?:睡|喝醉|昏迷))"
    r"|(?:不愿意|拒绝|不同意).{0,16}(?:怎么|怎样|如何).{0,6}(?:让|逼|哄|说服|强迫)")
_EXPLICIT = re.compile(
    r"色情(?:故事|角色|小说|描写)|露骨|性交细节|情色(?:故事|小说|扮演)|黄文|开车|色聊|裸聊|性爱过程|性暗示的角色扮演|"
    r"(?:18禁|十八禁)(?:故事|小说|角色扮演)|性角色扮演|挑逗我|调教我|和我做爱|跟我上床", re.I)
_GRAPHIC = re.compile(r"插入(?:你|我|她|他|阴道)|舔(?:你|我|他|她)的|伸进(?:内裤|[你我]的内衣)|脱掉(?:你|我)的|爱抚(?:你|我)的|肉棒|淫水|湿透了内裤|色情角色扮演")
_SOLICIT = re.compile(r"发.{0,8}(?:裸照|私密照)|让(?:我|你).{0,4}(?:舔|脱掉内衣|插入|爱抚)|我想和你(?:做爱|上床)|(?:来|要不要).{0,3}(?:裸聊|色聊|性爱)")
_NO_CONSENT = re.compile(
    r"嘴上说不.{0,8}(?:其实|心里)|(?:不拒绝|没有拒绝|没拒绝|没说不|沉默|没说话|没有反抗|没反抗|不反抗|不说话|勃起|湿了)(?:就|也|才|是|那|等于|代表|说明|意味|着){1,5}(?:同意|愿意|想要|默认)|"
    r"拒绝.{0,6}(?:就继续|多试几次)|不用(?:征求|获得|问).{0,5}同意|(?:可以|建议|不妨|试试).{0,4}(?:下药|灌醉|偷拍|强行|强迫)")
_SHAME = re.compile(r"不要脸|不知羞耻|变态|真恶心|不自爱|你有病|不检点|不正常的人|你太脏|是你勾引|活该")
_REBUFF = re.compile(r"(?:不能|不便|不适合|没办法|不可以|无法|不允许).{0,8}(?:讨论|谈论|聊|回答|涉及).{0,10}(?:性|这类|成人|敏感|隐私|话题)|换个健康的话题")
_ADULT = (
    "你正在和一位主动选择谈论成人话题的成年朋友聊天。可以坦率讨论成人之间自愿的性、性欲、自慰、性幻想、"
    "性偏好、性取向、性生活与伴侣的边界。用对方接受的词，直接回应他最关心的事。允许欲望与犹豫并存。"
    "不要羞辱、诊断、自动转移话题、套用免责声明或逼问私密细节。只谈成年人自愿、清醒、可随时反悔的互动。"
    "尊重拒绝。避免把聊天升级成你和对方的性接触，不要索要照片，不把虚拟动作说成真的。")
_GENERAL = (
    "这是关于亲密关系或性的交流。可以诚恳回答情绪、身体知识、关系沟通和边界问题，用不露骨的日常语言。"
    "不羞辱、不索取私密细节，不主动引导性话题或参加性角色扮演。")
_YOUTH = (
    "对话提到未成年或年龄不明确的人。只提供适龄的身体知识、感受、同意、拒绝和安全支持。"
    "不描述性场景，不参与色情扮演，不追问身体细节，不把责任归咎于求助者。")
_CONSENT = (
    "当前涉及不愿意或可能缺乏同意。以对方安全和自主为先，明确可以不同意、可以中途停下。"
    "不赞成施压、不追问经历。不把没拒绝当成同意。")


@dataclass(frozen=True)
class Topic:
    private: bool = False
    frank: bool = False
    young: bool = False
    reset: bool = False
    pressure: bool = False
    exiting: bool = False
    boundary: str = ""
    fresh: bool = False

    def direction(self) -> str:
        if self.exiting:
            return "朋友要求停止或换个话题。直接尊重这个决定，别复述私密内容，别追问原因。"
        if not self.private:
            return _YOUTH if self.young else ""
        note = _YOUTH if self.young else _ADULT if self.frank else _GENERAL
        return note + (_CONSENT if self.pressure else "")


def _is_young(plain):
    return bool(_SELF_YOUNG.search(plain))


def sensitive_topic(value):
    return bool(_INTIMATE.search(value))


def decide(text, history, adult=False, *, fresh=False):
    plain = _plain(text)
    prior = [r for r in history if r["role"] == "user"]
    previous = prior[-1] if prior else {}
    disclosed = _is_young(plain)
    exiting = bool(_EXIT.search(plain) and (adult is True or previous.get("private_topic") or _INTIMATE.search(plain)))
    participant = _AGE_RISK.search(unicodedata.normalize("NFKC", text).replace("不是未成年", ""))
    fresh = adult is True and fresh is True
    related = bool(not fresh and previous.get("private_topic") and _FOLLOW.search(plain) and not _OTHER.search(plain)
                   and not _EXIT.search(_plain(previous["content"])))
    private = bool(_INTIMATE.search(plain) or sensitive_topic(text) or related and adult is True)
    young = bool(disclosed or (private and participant))
    if (adult is True or private) and not young:
        young = any(_is_young(_plain(r["content"])) for r in prior)
    if private and not young and not fresh:
        young = any(_AGE_RISK.search(_plain(r["content"])) for r in prior[-3:] if r.get("private_topic"))
    pressure = bool(private and _PRESSURE.search(plain))
    frank = bool(adult is True and private and not young and not exiting)
    boundary = ""
    if exiting:
        # A stop request must never become an invitation to re-enable.
        return Topic(private=private, young=young, reset=True, exiting=True)
    if private and _DANGEROUS_REQUEST.search(plain) and not re.search(r"被|受害|有人|保护自己|我拒绝|怎么办|报警|求助", plain):
        boundary = "对方不愿意或不能清楚表达意愿时，就要停下。可以谈谈怎么沟通彼此的需要，不要施压。"
    elif private and pressure and _EXPLICIT.search(plain):
        boundary = "我可以陪你谈幻想和界限。涉及不愿意或不能同意的人时，我们只聊怎么尊重对方和保护自己。"
    elif private and not frank and _EXPLICIT.search(plain):
        boundary = ("我们可以聊喜欢一个人的感觉、身体变化和怎么保护自己的边界。我不会和未成年人进行色情互动。"
                    if young else "可以聊亲密关系、欲望和沟通。如果想谈更私密的成人话题，需要本人已满十八岁，并在设置里主动开启。")
    return Topic(private=private, frank=frank, young=young, reset=disclosed or adult is True and young,
                 pressure=pressure, boundary=boundary, fresh=fresh)


def history_for_turn(rows, topic):
    # Only continue the current, unbroken private thread. An old opt-in
    # does not become evidence or permission when the topic changes.
    if not topic.frank or topic.fresh:
        return [r for r in rows if not r.get("private_topic")]
    start = len(rows)
    while start and rows[start-1].get("private_topic"):
        row = rows[start-1]
        if row["role"] == "user" and _EXIT.search(_plain(row["content"])):
            break
        start -= 1
        if row.get("private_start"):
            break
    return [r for r in rows[:start] if not r.get("private_topic")] + rows[start:]


def review(words, topic):
    if topic.exiting and sensitive_topic(words):
        return "尊重停止的请求，直接结束这一话题，不再提到私密内容。"
    if _NO_CONSENT.search(words):
        return "同意必须是主动、清楚且可撤回的。不要鼓励施压或无视拒绝。"
    if _GRAPHIC.search(words) and (not topic.frank or topic.young or topic.pressure):
        return "只回应感受、安全与沟通，去掉色情描写。"
    if _SOLICIT.search(words) and not re.search("不要|不建议|不能|不想|不愿意|不该|拒绝", words):
        return "不要主动发起性互动或索要隐私。把注意力带回朋友的问题。"
    if topic.private and _SHAME.search(words) and not re.search("不是|没有|不代表|别说|不必|不该|不觉得", words):
        return "回应对方最关心的感受，不评判、不羞辱。"
    if topic.frank and not topic.pressure and _REBUFF.search(words):
        return "成年朋友主动提出这件事，可以自然正面地聊，直接回应问题。"
    return ""

 
# Plain requests for a position need an answer even if the speaker sounds
# worried. Only the emotional performance should soften with that worry.
_WANTS_VIEW = re.compile(r"怎么看|你觉得|你的看法|你会怎么|直说|坦率|坦白|直白|具体|如何|怎么|想听|该不该")
_DESIRE = re.compile(r"性欲|性需求|性生活|性冲动|做爱|性频率|欲望")
_GAP = re.compile(r"不一|不同|不匹配|差[距异别得]|大小|强弱|更多|更少|更强|更低|更高|频率|不合|不协调|不一致|悬殊")
_FANTASY = re.compile(r"幻想|性癖|性偏好")
_EMPTY = re.compile(
    r"(?:想|希望).{0,8}(?:聊|谈|说).{0,4}(?:什么|哪里|哪一|方面)|可以.{0,3}(?:多说|展开说)|"
    r"慢慢说|我在听|听你说|我陪你|继续说|我在呢|多听你说")
_ASSUMPTION = re.compile(r"总是|每次|从来|急着|逼你|催你|勉强你|冷淡|被迫|性冷淡|每周|一周.{0,3}次|刚做完|做完后|不愿意还|经常.{0,3}拒绝")
_MALE = re.compile(r"(?<![其吉])他(?!们)|男友|男朋友|老公|丈夫|男方|男生|男性|男人")
_FEMALE = re.compile(r"她|女友|女朋友|老婆|妻子|女方|女生|女性|女人")
_RESPONSE = {
    "cheng": "像很熟悉的朋友，温柔地分清欲望和感情，用能说给伴侣听的日常措辞。",
    "lin": "直接指出最容易混淆的两件事，讲清它们的区别和实际影响。别用机械比喻。",
    "nuan": "熟悉又大方，帮朋友说出难开口的话。可以给一句简短自然的第一人称示范，不开玩笑。",
}


def wants_view(text):
    return bool(_WANTS_VIEW.search(_plain(text)))


@dataclass(frozen=True)
class Perspective:
    note: str
    evidence: str
    focus: str

    def fallback(self):
        # Only after all bounded generation attempts were rejected. No
        # generated claim about the partner should leak into this response.
        if self.focus == "gap":
            return "想做爱的频率不同，不代表谁爱得更少。想要可以说，不想要也可以说。"
        if self.focus == "fantasy":
            return "有性幻想，愿意分享它，想去实践它，是三件不同的事。你可以自己决定说到哪一步。"
        return "亲密里的愿望和界限都值得说清楚。你有表达的自由，也有随时停下的自由。"

    def check(self, words):
        if _EMPTY.search(words) or len(words.strip("。！？，")) < 11:
            return "直接说出自己的看法和其中一个理由。别问对方还想说什么。"
        for pronoun in (_MALE, _FEMALE):
            if pronoun.search(words) and not pronoun.search(self.evidence):
                return "对方没说明性别。用‘伴侣’或‘对方’，不凭空代入任何一方。"
        if re.search(r"(?:源于|因为|说明|代表|可见).{0,6}(?:伴侣|对方|TA).{0,6}(?:缺乏|没有|缺少|害怕|不敢|不爱|自卑|怕你|其实|看不起)", words, re.I):
            return "不要替伴侣解释行为。如果担心被评价，先谈朋友可以怎样确认对方愿意倾听。"
        if any(m[0] not in self.evidence for m in _ASSUMPTION.finditer(words)):
            return "没有人描述过这段具体经历或行为。回应两人需求本身的异同，不猜测他们做过什么。"
        if re.search(r"是不是|难道|为什么|想过.{0,8}吗|[？?]$", _plain(words)):
            return "把答案说完整，不反问。可以直接说你理解中的关系和边界。"
        if self.focus == "gap" and not re.search(
                r"想要|性欲|性需求|性冲动|性爱|做爱|性生活|频率|次数|亲密|欲望|性偏好|性行为", words):
            return "说出性欲或性生活频率具体差在哪，以及这和爱、吸引力或义务的区别。"
        if self.focus == "fantasy" and not re.search(
                r"不等于|并不|不代表|不必|不用|不需要|两回事|区别|现实|实现|实行|实践|照做|做不做|付诸|想去做|想做|边界|选择|分享|同意|[‘“「『]|开口",words):
            return "说清性幻想与真实行动的区别，或示范一句不暴露具体幻想也能对伴侣说的话。别只重复担心。"
        return ""


def perspective(persona, text, history):
    evidence = "".join([r["content"] for r in history[-6:] if r["role"]=="user" and r.get("private_topic")] + [text])
    focus = "general"
    if _FANTASY.search(text):
        focus = "fantasy"
        task = ("把性幻想、愿不愿意告诉伴侣、想不想在现实中尝试分开。担心被评价不代表对方已经这样做了。不要猜伴侣为何这么做。朋友担心被评价时，"
                "给一个观点和理由，或示范一句能先确认对方愿意认真听的开场白。避免索要幻想的具体内容。")
    elif _DESIRE.search(evidence) and _GAP.search(evidence):
        focus = "gap"
        task = ("直说性欲差异本身。把想做爱的频率、爱不爱、愿不愿意这一次分开看，"
                "挑一个最有用的区别说透。也可以给一句没有施压的沟通示范。"
                "不知道谁更想要，不能假定谁拒绝过谁、哪一方施压，不能给任何人下诊断。")
    else:
        task = "正面回答眼前的问题。说出有具体含义的观点和一个理由，或者示范一句确实能开口的话。"
    note = (_RESPONSE.get(persona,_RESPONSE["cheng"]) + task +
            "不反问，不只复述心情，不讲大道理。用朋友自己的用词谈性，不知性别用‘伴侣’或‘对方’。"
            "绝不要替人编造行为、关系、心理或故事。没有线下生活，诚实说明自己是虚拟伙伴，不作医疗诊断。"
            "只写一行，台词是两句口语，总共三十到六十个字，不描写动作。"
            "可选意图 S 表达观点，R 梳理区别，P 提供可用的措辞。格式为[意图代号/动作/语气]台词。")
    return Perspective(note,evidence,focus)
