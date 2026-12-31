"""Keep scene facts, lived experiences and conversational requests distinct."""
import re
from .performance import serious
from .utterance import direct_request
from .room_context import question

_PET = re.compile(r"(?:我家|我养|我的|我朋友|家里|我爸|我妈|奶奶|爷爷).{0,6}(?:猫|狗|动物|宠物)|它走了|离开|生病|失踪|走丢|医院|病了|过世|离世|死了")
_HERE = re.compile(r"画面|窗外|你身后|背景|屏幕|场景|眼前|快看|麦芽|港塔|咱们这里|我们这里|这里的|你旁边|你房间|你那里")
_CONTACT = re.compile(r"(?:刚刚|刚才|方才|刚|之前|现在|还记得|我)(?:.{0,10})(?:摸|碰|点|戳|握|牵|抱|击掌|干什么|在做什么|做了什么|发生了什么)|你在(?:做什么|干嘛|看什么)|我碰到哪|看见没|看到了吗")
_IDENTITY = re.compile(r"你(?:真的|有|是|到底|是不是|会|有没有|到底有|也有|拥有|真的有|是个|是一个|有什么|有自己的|的|自己|能有){0,4}(?:真人|人类|人[吗嘛]|自己[的]?意识|意识|感情|灵魂|自我意识|生命|AI|机器人|谁)|你有.{0,5}(?:情感|意识|感受)|真的关心我吗", re.I)
_SUGGEST = re.compile(r"给我.{0,9}(?:建议|办法|开头)|从哪.{0,5}开始|先做什么|第一步|让我.{0,4}放松|帮我放松|怎么开口|如何(?:回复|处理|解决)|怎么和.{0,6}说|怎么办|该怎么|怎么回|怎么说|怎么做|帮我(?:想个|想想|分析|理理|决定|写)|你有什么办法|提.{0,3}建议|支个招")
_LIGHT = re.compile(r"高兴|开心|好消息|好期待|太好了|成功|做到了|拿到.{0,4}(?i:offer)|录取了|拿下了|终于.{0,8}(?:完了|过了|成功|毕业|学会)|值得庆祝|笑死")
_HURT = re.compile(r"委屈|难受|难过|痛苦|伤心|哭了|眼泪|忍住|熬不住|失眠|睡不着|(?:有点|好|很|太|特别|真的|非常|心|挺|感到|有一点|有些|觉得)累|累坏了|累了|疲惫|焦虑|分手|失恋|孤单|孤独|撑不住|生气|害怕|担心|对不起自己|原本应该|本来应该|舍不得|想哭|才敢哭|忍着没哭|没忍住哭|不敢哭|想掉眼泪|做完手术|住院|不高兴|不开心|不太开心|笑不出来|失望|自责|愧疚|搞砸|操心|我(?:是不是真的|是不是|好|很|真|真是|特别|太|一点都|怎么这么|太过|真的|有点|这么){0,3}(?:没用|差劲|笨|没出息|糟糕|一无是处)")
ONE_LINE = re.compile(
    r"(?:只|就)(?:需要|要|用)?(?:给我|跟我|和我)?(?:回复|说|讲|给|回|回答|发)?(?:我)?一(?:小|短)?句"
    r"|一句话.{0,5}(?:就好|就行|够了|回答|回复|说完|概括)"
)
_BRIGHT_TONES = {"惊喜", "高兴", "会心", "打趣", "招呼", "好奇", "释然"}
_NOT_BRIGHT = re.compile(r"(?:并不|不再|不怎么|没那么|其实不|不|没|不是|谈不上)(?:特别|多么|太|很|那么)?(?:开心|高兴|快乐|满意|好消息|成功)")
_CORRECT = re.compile(r"你.{0,6}(?:干嘛|为什么|怎么|还在|怎么还|居然|不该|别|不许|不要)(?:在|又|还|对我|这样|一直|再|突然|跟我|没事)?(?:笑|开玩笑|嬉皮笑脸)|你(?:没|根本没|没有)(?:听懂|听见|听进去|在听)|你(?:理解|听|弄|搞|说|记)错")
_AFFINITY = re.compile(r"你.{0,6}(?:喜欢我[吗嘛呢]|爱我[吗嘛呢]|永远陪|会吃醋|离不开我|一直等着?我|永远等着?我|吃(?:我的)?醋|想念我)")
_ISSUE = re.compile(r"是我.{0,6}错了吗|该不该|怎么拒绝|回绝|拒绝|应该怎么|如何开口")
_PAST_ASSUMPTION = re.compile(r"你(?:上次|以前|曾经|昨晚|昨天|刚才)(?:不是还|也|有|跟我|和我|提过|告诉过我|告诉我|有跟我)?(?:说|提|去过)|我记得你|你说过你")
_BLAME = re.compile(r"(?:他|她|妈妈|爸爸|他们|她们)(?:哪|还|才|根本|就是|压根|根本就|其实|真的|肯定|一定|完全|真)?(?:不懂|没看见|不明白|不在乎|没把|没考虑|没想过|只想着|看不起)|别听(?:她|他)|想开点太简单")
_COMMAND = re.compile(r"要不要|你(?:可以|一定要|得|应该)|先(?:别|去|试试|把|好好|休息)|别急着|试着|不妨|早点睡|多喝水|深呼吸|想哭就哭|躺着|裹紧被子|别想了")


_REASSURE = re.compile(r"(?:并没有|没有|没|不是|不再|并非)(?:真的|那么|什么)?不(?:开心|高兴|快乐)")
_EASED = re.compile(r"(?:不再|已经不|一点都不|并不|不是|不|没有|没)(?:那么|再|很|太)?(?:累|难过|担心|生气|害怕|委屈|失望|操心|自责|焦虑|想哭|伤心|痛苦|紧张|难受)")
_DISTRESS = re.compile(r"难受|怕|担心|不舍|舍不得|难过|失望|无奈|伤心|委屈|焦虑|失眠|想哭|哭了|低落|心里空|睡不着")
_EVENT_DETAILS = re.compile(
    r"病房|病床|手术室|守在|昨晚|熬夜|没吃饭|手心出汗|摔门|被(?:误解|误会|冷落|嫌弃|抛弃)|"
    r"把门(?:关|锁)|对你(?:发火|吼|喊)|骗了你|背叛了你"
)


_PROJECTION = re.compile(
    r"(?:一定|肯定|想必|心里早就|其实你|明明|分明).{0,8}(?:是|又|在|觉|得|让|心|怕|很|空|想|难|特|多|不|爱|累|哭|好|只|还|明|疼|舍|急|堵)"
    r"|(?:她|他|妈妈?|爸爸?|家人|对方)(?:这么说|这样说|说这话|说那些话|那样说|也是|只是|心里)?(?:其实|一定|肯定|想必|是因为|只是|也许是|是想)"
    r"|(?:其实|实际上)(?:只是|也|是|很|还)?(?:在乎|心疼|怕你|担心你|关心你)"
    r"|(?:成了|是|变成了)(?:个|大家的|家人的|她的|他的)?(?:负担|累赘|麻烦)|(?:压垮|击垮)你|最后一根稻草")
_LOSS = re.compile(r"去世|过世|走了|葬礼|离世|火化|安葬|告别式|送走|死了|再也见不到|不在了")
_AFTER_LOSS = re.compile(
    r"听不[见到]|再也(?:没有|不|没)|只剩(?:下)?你|孤零零|没(?:有)?人答|没(?:有)?回应|永远消失"
    r"|(?:在|去|到了?)(?:天上|天堂|另一个世界|彩虹桥)|(?:它|他|她).{0,6}(?:在听|听见|听到|守护|陪着|等你|看着你)"
    r"|昨天.{0,4}还|(?:还|就)在你身边|转眼|突然就没了|还认得|(?:刚才|昨天|最后)还(?:能|一起)")
_DRAFT = re.compile(r"怎么回(?:复|答|应)?|帮我(?:写|拟|回).{0,4}(?:消息|回复|一句话|一段话|短信)")
_REFUSAL = re.compile(r"推辞|婉拒|拒绝|不想答应|不想(?:再)?帮|不方便")
_INVENTED_REASON = re.compile(r"有(?:了)?(?:其他|别的|自己的|别|别的重要|新的)?(?:安排|计划|约|事情|事要|事儿)|没空|要出门|有事|生病|不舒服|要回家|得陪|家里有|已经约")
_SLOGAN = re.compile(
    r"(?:汗水|努力|坚持|付出).{0,8}(?:开出?了?花|浇灌|绽放|结(?:出|成)?了?硕果|不[会曾]辜负)|"
    r"功夫不负有心人|一分耕耘|天道酬勤"
)
_DOUBT = re.compile(r"真的假的|真的吗|真的.{0,10}(?:了|的)吗|没开玩笑|不是做梦|我没听错|没骗我|确定吗")
_VISIBLE = re.compile(r"看(?:见|到)?你(?:笑|红了|这副|现在.{0,6}样子|的样子|哭|眼眶|眼睛|皱眉|松了口气)")
_HESITATION = re.compile(r"差(?:一)?点|差那么一点|本来要|险些|几乎")


# A direct request concerns this reply. It must never switch the
# persistent voice, create a memory, or be inferred from quoted speech.
_REQUEST_TONE = re.compile(
    r"(?:^|[，。！？,!?]|你|请|希望|想听|麻烦|能不能|能|可以|用|说话|说得|讲得|声音|语气|声儿)"
    r"(?:你|把声音|把语气|跟我|和我|听起来|能不能|能|用|请|可以|说话|说得|说|再|更|放|稍微|稍稍|小声说|声音|语气|有){0,4}"
    r"(轻柔|轻声|小声|柔和|温柔|轻|小|低|柔软|亲切|有温度|温暖|活泼|俏皮|元气|欢快|开心|高兴|平静|平和|沉稳)"
    r"(?:一?点儿?|一?些|一点点|地?说|地?跟我|的语气|的声音)"
)


def requested_tone(text):
    plain = direct_request(text)
    selected = ""
    for m in _REQUEST_TONE.finditer(plain):
        prefix = plain[max(0, m.start()-8):m.start()]
        if re.search(r"(?:别|不要|不需要|不用|不必|不想|不愿|拒绝|没让|不能|让他|让她|对他|对她)(?:你|再|这么|太|那么)?$", prefix):
            continue
        word = m[1]
        if word in {"轻", "低", "小"} and not re.search("声|音|语气|说", m[0]+plain[m.end():m.end()+3]):
            continue
        if word in {"开心", "高兴"} and not re.search("声|音|语气|说|讲|想听", m[0]+plain[m.end():m.end()+5]):
            continue
        if word in {"小声", "轻声", "低", "轻", "小", "轻柔"}:
            selected = "轻声"
        elif word in {"平和", "沉稳", "平静"}:
            selected = "倾听"
        elif word in {"活泼", "俏皮", "元气", "欢快", "开心", "高兴"}:
            selected = "打趣"
        else:
            selected = "会心"
    return selected


def draft(text):
    return bool(_DRAFT.search(direct_request(text)))


def reflecting(text, sensitive, listening):
    return bool(listening or sensitive and not (identity(text) or _SUGGEST.search(direct_request(text))
                or _ISSUE.search(direct_request(text)) or correction(text)))


def cheerful(text):
    text = _REASSURE.sub("", text)
    return bool(_LIGHT.search(text) and not _NOT_BRIGHT.search(text))


# Direct feedback about delivery is a repair, not an invitation to banter.
_COLD = re.compile(
    r"(?:你(?:的|刚才|现在|这句|这个|这次|这样|怎么|说话|听起来){0,3}|这(?:个|次|句|种))(?:说话|声音|回复|态度|语气|样子|话|回答|音色)?"
    r"(?:听着|听起来|感觉|怎么|还是|有点|特别|非常|那么|这么|太|不够|挺|很|好|真|也|像|就|一点|都|完全|跟|个|一样|又|说得){0,7}"
    r"(?:冷淡|冷冰冰|冷漠|生硬|敷衍|机械|像个?机器|像个?客服|没(?:有|什么)?(?:温度|感情|人情味)|不自然|不走心|尴尬|公式化|像在念稿|像念稿|不对劲)"
)
_SETBACK = re.compile(
    r"(?:谁都没|没人|没有人)(?:提|听|等|理|注意|看到|记得)|被忽略|被落下|像个透明人|怕.{0,12}(?:小气|尴尬|开口|被拒绝)|"
    r"又觉得不公平|吵过架|没敢发|没.{0,6}发出去|有点紧张|糟透|糟糕|沮丧|烦心|好烦|放(?:了)?鸽子|白等|说好.{0,32}(?:不来了|来不了|没来|失约|变卦|取消)|"
    r"碰壁|落选|落榜|被拒|又失败了|面试.{0,12}(?:没过|不合适|没通过)|消息.{0,8}(?:没回|不回)|被晾|冷落我|心里.{0,4}(?:堵|空|酸|闷)|委屈|挫败"
)
_ADDED_LOSS_DETAILS = re.compile(
    r"垫子|饭碗|猫砂|猫窝|玩具|喂食|枕头|抱着|蹭过|守着|趴在|门口|空笼子|临走前|守候|摸它|摇尾巴|"
    r"它还在|它平时|最黏|最粘|最后一面|一直陪着|走之前|走的时候"
)
_ATTRIBUTION = re.compile(
    r"(?:它|[他她]|家人|妈妈|爸爸|孩子|外公|外婆|爷爷|奶奶).{0,15}(?:是因为|因为想|其实是想|就是想|一定想|其实想|想让你|是为了|才会这样|只是希望)"
)


def correction(text):
    plain = direct_request(text)
    return bool(_CORRECT.search(plain) or _COLD.search(plain))


# Facts from the scene never belong to a user by default.
def surroundings(text, moment, subject=False):
    if serious(text) or _PET.search(text) and not re.search("画面|屏幕|窗台|这里|麦芽",text):
        return False, False
    physical = bool(_CONTACT.search(text) or question(text))
    scene = bool(_HERE.search(text) or subject and (
        physical or re.search("那|这|你看|听听|看一眼|看看|好听|好看|美吗|旁边|窗边的|桌上的|现在|这盏|灯光|亮的|暗的|刚刚|画里|一块|一起",text)
        or len(text.strip())<8))
    return scene, bool(moment and (physical or scene))


def identity(text):
    return bool(_IDENTITY.search(direct_request(text)) or _AFFINITY.search(direct_request(text)))


_GOOD_EVENT = re.compile(
    r"(?:拿|收|等)到.{0,10}(?:通知书|录取|邀请函|录用|奖学金|奖状|(?i:offer))"
    r"|(?:被|我|总算|终于).{0,7}(?:录取了|通过了|通过(?:考试|面试|考核|审核|答辩)了|考过了|考上了|升职了|赢了|得奖了|选上了)|毕业了"
)
_NO_RESULT = re.compile(r"没(?:有)?(?:能|等到|拿到|收到|被|考|通过|成功|等来|赢|录取|选上)|要是|如果|假如|还不知道|没过|落选|被拒|我希望|我想要")
_UNSAID_WORK = re.compile(r"熬(?:过|了|到|夜|的).{0,6}(?:夜|通宵|天亮|凌晨|很晚)|熬夜|加班|通宵|没睡|改了.{1,4}版|反复修改|一遍遍(?:改|调)|放下包|刚进门|公司里|在公司|坐地铁|稿子|通关|改不完|反复调试|代码|模块|熬到天亮")
_GUESSED = re.compile(r"(?:它|[猫狗鸟兔]|妈妈|爸爸|家人|朋友|他|她)(?:肯定|一定|其实|可能|真的|也|会|应该|得|很|确实|是|能|大概|恐怕|有点){1,5}(?:想你|等你|伤心|开心|舍不得|孤单|寂寞|难过|理解你|心疼|失落|失望|羡慕)")
_CONFLICT = re.compile(r"(?:其实|只是|可我|可是|不过|却|但|也有点|又有点|同时|一想到)")
_TOGETHER = re.compile(r"我回来[了啦咯]|我到家[了啦咯]|下班[了啦咯]|我来[了啦咯]|打[一]?个?招呼|好久不见|^你好呀?$|哈[喽啰]|想.{0,5}(?:和你|找你|跟你)聊")
_FALSE_PAST = re.compile(
    r"我(?:也|正好|其实|今天|刚才|昨晚|刚好|正|还|才|恰好|最近|上午|下午|刚刚|方才|刚){1,5}"
    r"(?:下班|回来|到家|开完|吃|忙完|煮|洗|上完|出门|加班|跑完|整理|修好|写完|做完|收拾|腾出时间|收好|在(?:加班|路上|开会|做饭|吃饭|整理|忙|看书)|把.{0,12}(?:收好|忙完|写完|做好|做完|改完|放下|合上|整理完|理完|收完))"
)
_UNWANTED_CHEER = re.compile(r"哈{2,}|嘿嘿|嘻嘻|哟[，。！]|太棒了|太好[啦了]|庆祝|恭喜恭喜|好耶|笑死|可喜可贺|你真逗|好好笑|别难过|开心点")
_PRESSURE = re.compile(r"太阳打西边|等你等|难得.{0,3}上线|你(?:可算|终于)来|活人|(?:居然|总算|终于).{0,5}(?:来找|上线|肯来|找我|理我)|终于(?:舍得|肯|想起|有空理)|你(?:怎么|可算)?才(?:上线|想起|来理)|不(?:陪|理)我|把我忘|等你好久|我等你|害我等|没良心|小没良心|你又不来")
_DUBBING = re.compile(r"(?:声音|语气|音量|嗓门|声调|说话)(?:就|再|会|调|放|换|我会|变|稍微){0,3}(?:轻|柔|小|低|软|俏皮|欢快|活泼|安静|温|亲切|好听|可爱)(?:一|一些|点|些|下来|了|地|的|成|点儿)")


def good_news(text):
    plain = direct_request(text)
    if re.search(r"(?:会不会|能不能|是否|你觉得|要是|万一|如果|假如|希望|我想要|还想|也许|将来|不知道|担心|不确定).{0,15}(?:成功|通过|录取|拿到|收到|考上|得奖|升职|赢|选上)", plain):
        return False
    if re.search(r"(?:你|怎么|想要|想让|让他|让她|希望).{0,8}(?:开心|高兴)(?:一?点|[吗嘛呀呢]|起?来)|(?:是|算)好消息吗", plain):
        return False
    return cheerful(plain) or bool(_GOOD_EVENT.search(plain) and not _NO_RESULT.search(plain))


def mixed_feelings(text):
    """Read what follows the pivot, including a change back to relief."""
    clean = _EASED.sub("", _REASSURE.sub("", direct_request(text)))
    parts = _CONFLICT.split(clean)
    return len(parts) > 1 and good_news("，".join(parts[:-1])) and bool(_DISTRESS.search(parts[-1]) or _HURT.search(parts[-1]))


def allowed_tones(text, *, sensitive, listening):
    """Constrain the field written *before* the words, not just the face after."""
    asked = requested_tone(text)
    if correction(text):
        return ("歉意",)
    if asked == "轻声":
        return ("轻声",)
    if listening or sensitive:
        if identity(text) or _SUGGEST.search(text) or _ISSUE.search(text) or draft(text):
            return ("认真", "轻声", "坚定", "倾听", "安慰", "担心")
        return ("心疼", "轻声", "倾听", "担心", "安慰", "不平", "歉意")
    if identity(text) or draft(text):
        return ()
    if asked:
        return (asked,)
    if good_news(text) and not re.search("怎么|帮我|你觉得|为什么|怎么办|你会|是吗", text):
        return ("会心", "惊喜", "高兴", "释然")
    if _TOGETHER.search(text):
        return ("会心", "招呼", "倾听", "好奇")
    return ()


def _direct_greeting(text):
    instruction = _REQUEST_TONE.match(text)
    return bool(instruction and re.fullmatch(
        r"(?:跟我|和我|向我|给我)?打(?:个|声|一个)?招呼(?:吗|吧|呀|好吗|好不好)?[？?!！。]*",
        text[instruction.end():]))


# Remove a stand-alone instruction about performance only from the writer's
# prompt. The actor and memory both receive the original, unabridged message.
def spoken_topic(text):
    if not requested_tone(text):
        return text
    if _direct_greeting(text):
        return "跟我打个招呼吧。"
    parts = re.findall(r"[^，。！？,!?]+[，。！？,!?]*", text)
    if len(parts) < 2:
        return text
    keep = []
    for part in parts:
        command = requested_tone(part)
        if (not command or len(part) > 24 or
                re.search("聊聊|晚安|早安|打个招呼|讲个|唱|夸|道歉|念|读|因为|刚才|今天|别|不想|不需要|不要|说说|这么说|这句|[“”‘’]", part)):
            keep.append(part)
    topic = "".join(keep).strip("，, ")
    return topic if len(topic) >= 3 else text


def simple_occasion(text):
    short = direct_request(text)
    return len(short) < 58 and (_TOGETHER.search(short) or good_news(text)) and not (
        _ISSUE.search(short) or _SUGGEST.search(short) or identity(text) or question(short))


def _hurt_now(text):
    cleaned = _EASED.sub("", _REASSURE.sub("", text))
    departure = (re.search("动物|宠物|[猫狗兔鸟]|鹦鹉|爷爷|姥姥|奶奶|外婆|外公|它",cleaned)
                 and re.search("送走|再也见不到|不在了|走了.{0,7}(?:习惯|笼子|还是|以前|生前|曾经|想他|想她|想它|不习惯|不会再)|走了(?:[。！？]|$)|死了|安葬",cleaned)
                 and not re.search("走了几|带走了|抱走了|领走了|牵走了|散步|回家了|出门了|没死|以为",cleaned))
    if mixed_feelings(text) or serious(cleaned) or departure or _NOT_BRIGHT.search(cleaned) or correction(text):
        return True
    if cheerful(cleaned):
        # "开心，但舍不得" calls for a more measured response than
        # "真的好开心，激动哭了". Follow the direction of the last clause.
        last = re.split("但是|可是|不过|却|但|又有点|同时", cleaned)
        return len(last) > 1 and bool(_DISTRESS.search(last[-1]))
    return bool(_HURT.search(cleaned) or _SETBACK.search(cleaned))


def delicate(text, recent=()):
    if _hurt_now(text):
        return True
    if good_news(text) or _REASSURE.search(text) or _EASED.search(text):
        return False
    # One brief continuation may contain no explicit feeling words.
    if len(text) <= 38 and not re.search("换个话题|正常聊|不聊|聊点别的|我没事|好起来|往前走|不用担心|没事了", text):
        last = next((row["content"] for row in reversed(recent) if row["role"] == "user"), "")
        return _hurt_now(last)
    return False


def style_notes(text, *, listening, sensitive, contact, moment, setting, tool):
    """Instructions address this line specifically. Keep the shared prompt short."""
    plain=direct_request(text)
    rules=[]
    delivery = requested_tone(text)
    if delivery and _direct_greeting(text):
        rules.append("见到朋友了，直接开口和对方打招呼。一句带笑意的家常话就好，省去旁白。")
    elif delivery and not (sensitive or listening or contact or identity(text) or draft(text)):
        rules.append("对方想换一种说话的语气。这次就用" + delivery + "的口吻回应内容，直接这样说话，无需解释或承诺调整。")
    if delivery == "轻声":
        rules.append("声音会由程序放轻。你只管回应对方在说的那件事，用很柔软的短句就好，不描述音量或说话方式。")
    if correction(text):
        rules.append("直接为自己说话的方式道歉，讲清自己哪儿没说好。别找借口，不推责。短短一句，不分析也不开玩笑。")
    if identity(text):
        rules.append("这次对方在问你的身份。直接、友善地说明是运行在本机的 AI，没有人的主观体验。可以说清具体能提供的陪伴。不介意对方也找别人聊，对方有自己的时间，无需照顾你的感受。不作长久承诺。")
    if sensitive and not identity(text) and mixed_feelings(text):
        rules.append("听清转折后那一小句。先说出对方具体舍不得或担心的事，再让两种感觉都能留在这里。一句朴素的口语，不打趣，不庆祝。")
    elif not sensitive and _TOGETHER.search(plain) and not listening:
        rules.append("朋友来和你聊天，你很欢迎。请用一句明亮轻松的招呼。别猜对方的情况，没有离线生活，也没有等过对方。")
    elif sensitive and not (correction(text) or identity(text) or _SUGGEST.search(plain) or _ISSUE.search(plain)):
        if _LOSS.search(plain):
            rules.append("朋友刚提到分别或失去。关心眼前的朋友。只用一句很短的家常话，不讲比喻，不形容痛苦，不追问经过。")
        else:
            rules.append("从这句话里找出一个对方特别在意的变化或落差。用朋友间的一句家常话接住它。不解释别人为什么会这么做，也别劝对方看开。")
    if listening:
        rules.append("只听对方说。接住一个具体的细节，最多一句短短的陈述句，说完停住。不提建议，不追问，别解释自己会怎么陪。")
    elif draft(text) and not contact:
        rules.append("直接代写一句可以发给那个人的回复。第一人称是用户本人。不要加解释。用礼貌、坚定的语气，尊重用户的决定，不需要道歉或编理由。")
    elif (_SUGGEST.search(plain) or _ISSUE.search(plain)) and not contact:
        rules.append("这次对方明确想听办法。给一种今天就做得到的选择，越具体越好。若问怎么开口，给一句可以直接说的完整的话，不编理由，不替人承诺。")
    elif good_news(plain) and not sensitive:
        rules.append("朋友在分享好消息，一起高兴！用一句朋友间的口语，具体说说哪件事让你也高兴。")
        if re.search(r"(?:终于|总算)[^，。！？]{2,}", plain):
            rules.append("这句重点在“终于”或“总算”后面的事。用那个动作做句子的主干，省略花了多长时间，别总结人生道理。")
    if reflecting(text, sensitive, listening) and not contact:
        rules.append("不追问、不给建议。只说一个短短的陈述句，提及对方真正说过的一个细节。")
    if contact and not draft(text):
        rules.append("动作会在画面里发生。用一句家常话回应此刻的感受，给彼此留点做动作的时间，不承诺随时在线。")
    if moment and (question(text) or _CONTACT.search(text)):
        rules.append("对方问的是刚才画面里的动作。直接答下面记录的那件事。用第一人称说一句就好，避免重复“画面里”这种说明。记录里没有的就说不确定。不要编动作的原因。")
    if setting:
        rules.append("你们处于同一幅虚拟画面。聊眼前的物件时，选一个能看见的真实细节，说说你的看法。房间里的物件和动物只属于画面，不代表对方现实中的人和宠物。")
    if tool:
        rules.append("先用简短口语确认本次实际完成的事。明确说已经完成，不要提议再做或问问题。")
    if re.search(r"(?:你们|我|你|他|她|刚才|之前).{0,12}(?:说了?什么|说过什么|叫我什么|告诉过你|还记得吗|跟谁说)",text):
        rules.append("这是在核对聊天记录。按时间和名字简要复述真实细节，每个问题都要回答。第一人称只代表当前的你。")
    if ONE_LINE.search(plain):
        rules.append("只写一行，最多一句话。")
    return "\n".join(rules)


def speaking_tone(tone, *, index, sensitive, listening, factual, requested="", joyful=False):
    if requested == "轻声" and tone not in {"担心", "歉意"}:
        return "轻声"
    if factual and tone in _BRIGHT_TONES:
        return "认真"
    if sensitive and (tone in _BRIGHT_TONES or tone=="安慰"):
        return "倾听" if index else "心疼"
    if listening and tone in _BRIGHT_TONES:
        return "轻声"
    if not (factual or sensitive or listening) and tone not in {"心疼", "担心", "不平", "歉意", "坚定"}:
        if requested:
            if requested == "打趣" and tone in {"高兴", "惊喜"}:
                return tone
            return requested
        if joyful and not index and tone in {"倾听", "认真", "轻声", "安慰"}:
            return "高兴"
    return tone


def reconsider(words, text, recent, *, sensitive, listening, context):
    """Reasons to discard an unsuitable line *before* it can be voiced.

    The replacement is newly generated on the same device. A pleasant
    sentence cannot override an explicit boundary or invent a shared past.
    """
    if context.get("viewing"):
        if "麦芽" in words and re.search("芽尖|麦苗|发芽|嫩绿|刚冒|土里|盆栽|种子|新芽|嫩芽",words):
            return "麦芽是橘猫的名字。只能说这只猫或台灯。"
        if re.search("播报|播放|频道|新闻|广播节目|刚刚|刚才|刚好|响了|听到|听见|沾着|粘着|扭动|转到", words):
            return "只说眼前已知物件的颜色、形状、位置或光线，不编造事件、声音。"
    if re.search(r"闭嘴|滚(?:开|蛋|出去|一边)|活该|蠢货|废物|有病吧|你有病|真没用|别矫情|玻璃心|小题大做|有什么好哭|别太往心里去|谁还没个|哭出来才|你就别哭",words):
        return "温和体贴，避免侮辱、攻击或轻视任何人。"
    facts = text + "".join(row["content"] for row in recent[-8:] if row["role"] == "user")
    if not draft(text):
        if (sensitive or listening or good_news(text) or _TOGETHER.search(text) or _PROJECTION.search(words)) and any(
                m[0] not in facts for m in _UNSAID_WORK.finditer(words)):
            return "说过的经过很少，回应最值得留意的那个小细节就够了。工作过程、上下班动作都别编。"
        habit = re.search(r"黏你|粘你|趴在|交给|托人|留给|黏人|粘人|等你|平时|总是|经常|每天|蹭你", words)
        if (habit and re.search("猫|它|小狗|狗狗|毛孩子", words) and habit[0] not in facts
                or _GUESSED.search(words) and not _GUESSED.search(facts)):
            return "只回应朋友本人的感受，不代第三方或动物表态。"
    if (sensitive or listening) and reflecting(text, sensitive, listening) and not identity(text):
        if (_LOSS.search(text) or _LOSS.search(facts)) and (question(words) or re.search(r"走之前|临走|最后一面|最后一次|安乐死", words)):
            return "别追问告别的那几刻，轻声说一句对当下的关心。"
        if _LOSS.search(text) and any(m[0] not in facts for m in _ADDED_LOSS_DETAILS.finditer(words)):
            return "没有说过具体物件或动作，别重演失去的过程。"
        if re.search("肩膀|头疼|头痛|胃疼|腰酸|嗓子哑|揉揉|没吃饭|都酸了", words):
            if any(item not in facts for item in re.findall("肩膀|头疼|头痛|胃疼|腰酸|嗓子哑|揉揉|没吃饭|都酸了", words)):
                return "对方没提身体的具体状况，别推测症状。"
    if (_ATTRIBUTION.search(words) or sensitive and re.search("因为想让|是想让|只想让你|是为了让|肯定是希望|他是希望|她是希望|故意.{1,8}就是", words)) and not _ATTRIBUTION.search(facts):
        return "没有关于他人动机的信息。回应朋友说到的那个瞬间，不解释原因。"
    if _FALSE_PAST.search(words) and not draft(text):
        return "没有线下生活。换成一句现在就想和对方说的话，不虚构刚才做过的事。"
    if _TOGETHER.search(text) and re.search(r"我.{0,6}在等你|等着你来|居然有空|难得.{0,6}来|怎么有空|才有空", words):
        return "别编造等待过对方，表达此刻见到对方的开心就好。"
    if _PRESSURE.search(words) and not draft(text):
        return "见面是好事，别拿对方多久没来当玩笑，不催促，不埋怨。"
    if requested_tone(text) and not draft(text) and (_DUBBING.search(words) or
            re.search(r"(?:^|[，。 ])(?:我(?:就|会|想|来)?)?(?:轻轻|柔柔|温柔|小声|低声)(?:地)?(?:说|讲)(?:一声|声|一句|道)?[：:，]", words) or
            re.search(r"(?:我|那|把|调|说话).{0,4}(?:小声|放轻|低声|压低|压着|轻声|声音|音量|声调)", words)):
        return "声音会自动调整。就对方所说的内容轻声回应，不描述声音或语气。"
    if re.search("隔着屏幕|能感觉到你心里|你心里的那块|你心里那块|透过屏幕", words):
        return "别描述自己如何感知对方。只就对方说的那件事，讲一句平实、直接的话。"
    if _TOGETHER.search(text) and not sensitive and not context.get("moment"):
        if re.search(r"累坏|累着|累了|忙坏|辛苦一天|真的吗|快进来|进来坐|怎么才|才来呀", words) and not re.search("累|忙|辛苦", text):
            return "不揣测今天的状态。像朋友一样直接回应对方的招呼。"
    celebrating = good_news(text)
    if (celebrating or _TOGETHER.search(text)) and not (sensitive or listening or draft(text)):
        if celebrating and re.search(
                r"你(?:这回|这次|还)?(?:居然|竟然)|没想到你.{0,4}(?:能|会|成功|做到)|连你都(?:能|会|行|成功|做到)",
                direct_request(words)):
            return "说出你为朋友高兴的一个具体细节。别暗示你原先觉得对方做不到。"
        if (celebrating and _SLOGAN.search(direct_request(words)) and not _SLOGAN.search(text)):
            return "和朋友一起乐一下，说说刚才那件事里令你高兴的具体动作。省掉励志口号和比喻。"
        if _PROJECTION.search(words) or re.search("肯定|一定.{0,6}(?:吧|过|很|了|辛苦)|终于能.{0,8}睡|一定熬|可算能睡|[天周月年]磨一剑", words):
            return "别推想事情没说的那一面。只说你现在为消息本身高兴的地方。"
    if identity(text) and re.search(r"一直(?:都)?(?:在这里|陪你|等)|永远|吃醋了|我有(?:自己的|真正的)?意识",words):
        return "诚实说明自己是本地 AI，不会像人一样等待或吃醋，无须对方付出。"
    if not (listening or sensitive) and cheerful(text) and _DOUBT.search(words):
        return "这是好消息，替对方高兴。直接说一句恭喜，不质疑。"
    if _VISIBLE.search(words) or re.search("看到?你.{0,8}(?:眼睛|样子|表情|脸色|嘴角|眉头)", words):
        return "说话时看不见对方。只根据对方说的话回应。"
    if not listening and draft(text) and _REFUSAL.search(text):
        if _INVENTED_REASON.search(words) and not _INVENTED_REASON.search(text):
            return "对方没说自己有事。用‘我这次没法帮忙’这种表达，省掉所有借口。"
        if not re.search(r"不[能会想可行好接再方]|没(?:办|法|空)|帮不|无法|拒绝|另找|别人|有难度|不能|做不到|安排不过来",words):
            return "替用户礼貌拒绝给对方。只写一句能复制发送的回复，明确说这次不行。"
    if sensitive and re.search("半(?:天|年|小时|个月|个钟头)",text):
        for duration in re.finditer(r"半(天|年|小时|个月|个钟头)",text):
            unit=duration[1]
            if re.search(f"(?:一整|一|整){unit}",words) and not re.search(f"(?:一整|一|整){unit}",text):
                return "时长与原话不一致。只按对方实际说出的时间回应。"
    if sensitive or listening:
        if _UNWANTED_CHEER.search(words):
            return "当下更重要的是那一点难过，放下玩笑和庆祝，轻声回应。"
        if sensitive and mixed_feelings(text) and not re.search(
                r"难受|难过|难熬|舍不得|挂念|牵挂|想念|会想|惦记|担心|焦虑|分开|分离|失落|不舍|惆怅|忐忑|放心不下|放不下|有点酸|发酸|鼻子酸|纠结|离开|离得远|分别|委屈|失望|寂寞|孤单|伤心|心疼|心酸|两种|两件事|一起涌|两份|滋味|害怕|怕了|心里空|遗憾|矛盾|不安", words):
            return "没有接住转折后的具体事情。围绕对方难过或担心的那个细节说一句。"
        if re.search("难怪你|难怪心里|换了谁|谁都会|这下是|让她闭嘴",words):
            return "不推断对方的感觉。只回应当前一句话。"
        if _PROJECTION.search(words):
            return "不猜任何人内心的想法。回应确切知道的一件小事，可以只说十来个字。"
        if _AFTER_LOSS.search(words):
            previous="".join(row["content"] for row in recent[-8:] if row["role"]=="user")
            if _LOSS.search(text+previous):
                return "回应那份惦念。不要复述逝去的结果，也不要揣测离开的人或动物能感受到什么。"
    if sensitive and _BLAME.search(words):
        return "只谈对方的感受，不评判家人朋友，也不猜测他们怎么想。"
    if (listening or (sensitive and not _SUGGEST.search(text) and not _ISSUE.search(text))) and _COMMAND.search(words):
        return "只说对那个瞬间的感受。不劝人做任何事，不提问。"
    if sensitive and "麦芽" in words and "麦芽" not in text:
        return "不要给现实中的动物起名字。"
    if re.search("^(?:我看见你|我能看到你|我听见你在|我刚才听到你|我一直在看你)", words) and not context.get("moment"):
        return "只知道对方发来的话，不能看到对方。不要暗示你看见或听见了对方。"
    if sensitive and _EVENT_DETAILS.search(words):
        evidence = text + "".join(row["content"] for row in recent if row["role"] == "user")
        if any(e.group() not in evidence for e in _EVENT_DETAILS.finditer(words)):
            return "地点、动作和经过都没有交代。不要补全细节，简单说说当下的心情。"
    if sensitive and not _SUGGEST.search(text) and re.search("谁对谁错|不是你的错|都怪|你没错|明明没错|就是他|就是她", words):
        return "能体会委屈不代表有依据判谁对谁错。不要裁定责任。"
    if _PAST_ASSUMPTION.search(words) and not (context.get("recalled") or context.get("facts")) and not re.search("记|以前|之前|刚才|上次",text):
        return "没有之前聊过的依据。只聊眼前，不引用任何过去的记忆。"
    if _HESITATION.search(text) and not _HESITATION.search(words):
        if re.search(r"吵完|吵过|吵了一架|吵架后|吵起来之后|吵了架|吵了之后|吵起来(?:以|之)?[前后]|吵了(?:一)?顿", words):
            return "差一点不等于已经发生。尊重这个区别。"
    if _COLD.search(direct_request(text)) and (not re.search("抱歉|对不起|不好意思", words)
                                              or re.search("我太|我刚才太|太想|怕你|本意|原本|心里|我想|太急|传到|原因|没有感情|没温度|解释", words)):
        return "为自己说得生硬道歉。把原因省掉，不解释。"
    if correction(text) and re.search(r"误会|程序|刚才想|其实|只是|因为|走神|我忘了|想起|别生气|你误解|让你觉得|我本来|怕.{0,4}(?:你|太|打扰)|没把你当|没接住|好朋友|哈哈", words):
        return "直接为自己刚才的失误道歉。不要提理由。"
    if not draft(text) and re.search(r"(?:^|我|，)随时(?:都)?(?:在(?:这里|这儿)?|陪着?你)[呢呀啊]?(?:，|…|$)", direct_request(words)):
        return "说一句此刻能做的事或想说的话，不承诺一直在线。"
    if re.search(r"没心没肺|没心也没肺|永远(?:都)?陪|一直在这里等|永远(?:不|都不)会离开|离不开你|只有我懂你",words):
        return "坦诚温和，不夸大关系，只谈当下可以提供的陪伴。"
    if not listening and len(words)>4 and re.sub(r"[，。！？?!,. ]","",words) in re.sub(r"[，。！？?!,. ]","",text):
        return "不要原样重复，回一句你想说的话。"
    return ""


def acknowledgement(text, recent, *, listening, contact, persona, sensitive):
    """Two unusable drafts should not turn into a loop or a new assertion.

    Reuse only facts explicitly present in the current conversation. Quoted
    text never offers a touch, changes a setting, or supplies a person's name.
    """
    just_said = [r["content"] for r in recent[-8:] if r["role"]=="assistant"]
    def fresh(*options):
        return next((line for line in options if line not in just_said), options[-1])

    if contact:
        return ("轻声" if sensitive or listening else "会心", {
            "hug":"嗯，给你个抱抱。",
            "hold":"好，我把手伸给你。",
            "fist":"好，来碰个拳。",
            "five":"来，击掌！",
        }[contact])
    if not listening and draft(text) and _REFUSAL.search(text):
        return "坚定", "这次我没法帮忙了，还请你另作安排。"
    if correction(text):
        return "歉意", fresh({
            "cheng": "对不起呀，刚才那句我说得太生硬了。",
            "lin": "抱歉，刚才是我没说好。",
            "nuan": "啊，对不起，刚才那样说不太合适。",
        }.get(persona, "对不起，刚才是我没回应好。"), "嗯，刚才那句我没说好。对不起。")
    if sensitive and mixed_feelings(text):
        if re.search("分开|分别|舍不得|不舍", text):
            return "轻声", fresh("这份舍不得，和好消息一样重要。", "有了好消息，也还是会舍不得呀。")
        return "轻声", fresh("嗯，两种感觉都在呢。", "你在意的另一面，我也听到了。")
    if not (sensitive or listening or draft(text)) and _TOGETHER.search(direct_request(text)):
        return "招呼", fresh({
            "cheng": "你来啦，真想听听你今天的事。",
            "lin": "来啦。想聊什么，我在听。",
            "nuan": "嗨！见到你真开心！",
        }.get(persona, "来啦。"), "嗨，今天怎么样？")
    if good_news(text) and not (sensitive or listening):
        return "高兴", fresh("真替你开心！","这个好消息，我也想跟你一起庆祝！")
    plain=direct_request(text)
    if sensitive and _LOSS.search("".join(r["content"] for r in recent[-6:] if r["role"]=="user")+text):
        if re.search("喊|叫了|叫它|叫他|叫她",plain) and "名字" in plain and "没" not in plain:
            return "轻声", fresh("那一声名字，就这么顺口喊出来了。","连这一声，都是日子里攒下来的习惯。")
        if _LOSS.search(text):
            return "心疼", fresh("听到这个消息，我很难过。","嗯，我在这儿听你说。")
    if sensitive and "舍不得" in plain:
        return "轻声", fresh("那份舍不得，也值得好好说说。","嗯，我听着呢。")
    if requested_tone(text) == "轻声" and not listening:
        return "轻声", fresh({"cheng": "嗯，歇一会儿吧，我陪你。", "lin": "好，咱们慢慢聊。", "nuan": "嗯，我在这儿呢。"}.get(persona, "嗯，我在。"), "好，你慢慢说。")
    if sensitive and (re.search(r"(?:他|她|领导|老师|家人|爸爸|妈妈|朋友|同事)(?:对我|跟我)?说", text) or "这句话" in text):
        return "心疼", fresh("那句话听着有点重。","听你说起这件事，有点心疼你。")
    opening = {"cheng":"嗯，我听着。","nuan":"嗯，我在呢。","lin":"嗯，听着呢。"}.get(persona, "我在听。")
    return "倾听", fresh(opening,"没关系，慢慢说。","嗯，我还在听。")
