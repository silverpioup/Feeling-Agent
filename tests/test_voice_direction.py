"""Voice direction, the dialogue-to-audio boundary, and 24 kHz pacing."""
import asyncio
import base64

import numpy as np
import pytest

from backend import companions, conversation_style as style, tts
from backend.performance import NOTES, instruction, make_cue
from scripts.voice_worker import PhraseGaps


@pytest.mark.parametrize("words,wanted", [
    ("你可以小声点说吗？", "轻声"),
    ("请你说话再温柔一点呀。", "会心"),
    ("声音放轻一些。", "轻声"),
    ("能不能用俏皮的语气跟我打个招呼？", "打趣"),
    ("能说得更平静一点吗？", "倾听"),
    ("她说“你能温柔一点吗”，我不知道怎么回。", ""),
    ("她说你轻声一点。", ""),
    ("我觉得今天开心一点了。", ""),
    ("别用欢快的语气。", ""),
    ("这只猫小一点。", ""),
])
def test_direct_delivery_request(words, wanted):
    assert style.requested_tone(words) == wanted


def test_intent_and_boundaries_take_precedence():
    def choose(tone, **args):
        base = dict(index=0, sensitive=False, listening=False, factual=False)
        return style.speaking_tone(tone, **{**base, **args})

    assert choose("认真", joyful=True) == "高兴"
    assert choose("倾听", joyful=True, listening=True) == "倾听"
    assert choose("高兴", requested="打趣", sensitive=True) == "心疼"
    assert choose("打趣", requested="轻声") == "轻声"
    assert choose("担心", requested="打趣") == "担心"
    assert choose("歉意", requested="轻声") == "歉意"
    assert choose("会心", requested="打趣", factual=True) == "认真"
    assert choose("轻声", requested="会心", listening=True) == "轻声"


def test_acting_notes_and_pacing():
    for persona in companions.SAMPLES:
        for tone in NOTES:
            for soft in (True, False):
                assert 0 < len(instruction(persona, tone, care=soft)) <= 120
    fast = make_cue("惊喜", "真的呀？", "nuan")["pause_ms"]
    steady = make_cue("惊喜", "真的呀？", "lin")["pause_ms"]
    assert 78 < fast < steady < make_cue("心疼", "嗯，我在。", "nuan")["pause_ms"]


@pytest.mark.parametrize("actor", ["cheng", "lin", "nuan"])
@pytest.mark.parametrize("request_key", ["chat", "comfort", "joy", "bad", {"text": "injected"}])
def test_audition_uses_only_authored_lines(monkeypatch, actor, request_key):
    jobs = []
    stream = []

    async def request(op, **props):
        assert op == "tts"
        jobs.append(props)
        yield {"event": "pcm", "data": base64.b64encode(bytes(1920)).decode()}

    async def send(event):
        stream.append(event)

    monkeypatch.setattr(tts, "is_configured", lambda: True)
    monkeypatch.setattr("backend.local_runtime.audio.request", request)
    asyncio.run(companions.preview(actor, send, situation=request_key))
    key = request_key if request_key in ("comfort", "joy") else "chat"
    assert [(p["tone"], p["text"]) for p in jobs] == list(companions.AUDITIONS[key][actor])
    assert all(p["persona"] == actor and p["care"] == (key == "comfort") for p in jobs)
    assert [ev["type"] for ev in stream] == ["header", "chunk", "chunk", "end"]
    assert [ev["cue"]["tone"] for ev in stream[1:3]] == [j["tone"] for j in jobs]


def _pace(signal, block, tone="会心", text="来啦，坐会儿。"):
    editor = PhraseGaps(tone, text, "cheng")
    parts = [editor.push(signal[start:start+block]) for start in range(0, len(signal), block)]
    return np.concatenate([*parts, editor.push(np.empty(0), final=True)])


def test_trim_only_padding_and_long_silence():
    # Include a full, low-level breath, a consonant onset and an ordinary pause.
    vowel = np.sin(np.arange(9600)*2*np.pi*212/24000).astype("f")*.082
    breath = np.random.default_rng(87).normal(0, .005, 7200).astype("f")
    breath[4799] = .073
    spoken = np.r_[vowel, np.zeros(3400, "f"), breath, vowel]
    raw = np.r_[np.zeros(12000, "f"), spoken, np.zeros(21600, "f"), vowel, np.zeros(12000, "f")]
    whole = _pace(raw, len(raw))
    for block in (234, 1917, 11423, 12288):
        assert np.array_equal(_pace(raw, block), whole)
    assert spoken.tobytes() in whole.tobytes()
    assert len(whole) < len(_pace(raw, 1234, "心疼")) < len(_pace(raw, 1234, "轻声", "过来……坐会儿。")) < len(raw)
    assert np.isfinite(whole).all()
    assert _pace(np.zeros(28800), 1211).size == 0

@pytest.mark.parametrize("words", [
    "你声音听起来好像个机器人。", "你刚才语气好生硬。", "你这样说话好冷漠。",
    "你说话一点都没有温度。", "你还是那么敷衍。"
])
def test_feedback_is_an_apology_not_a_joke(words):
    assert style.correction(words)
    assert style.delicate(words)
    assert style.allowed_tones(words, sensitive=True, listening=False) == ("歉意",)
    assert style.reconsider("哈哈，我是怕太热情！", words, [], sensitive=True, listening=False, context={})
    assert not style.reconsider("抱歉，刚才那句我说得有点生硬。", words, [], sensitive=True, listening=False, context={})


@pytest.mark.parametrize("words", [
    "她说“你声音好冷漠”。", "我同事说话很生硬。", "你是机器人吗？",
    "他回复得有些敷衍，我该怎么回？",
])
def test_someone_elses_tone_is_not_feedback(words):
    assert not style.correction(words)


def test_mixed_emotions_and_grounding_before_speech():
    q = "我拿到了外地的录取通知，可是一想到要和猫分开，又有点难过。"
    assert style.mixed_feelings(q) and style.delicate(q)
    tones = style.allowed_tones(q, sensitive=True, listening=False)
    schema = companions.score_schema([], brief=True, tones=tones)
    allowed = schema["properties"]["lines"]["items"]["properties"]["tone"]["enum"]
    assert not {"高兴", "惊喜", "招呼", "打趣", "会心"}.intersection(allowed)
    assert set(companions.LINE_TYPES["properties"]["tone"]["enum"]) == set(NOTES)
    for line in ["哈哈，这下连尾巴都要跟着你飞啦？", "真好呀，开心起来吧！",
                 "舍不得那只平时等你回家的猫。", "小猫肯定会寂寞的。"]:
        assert style.reconsider(line, q, [], sensitive=True, listening=False, context={})
    assert not style.reconsider("你还舍不得和它分开呀。", q, [], sensitive=True, listening=False, context={})
    assert not style.good_news("你觉得我能拿到录取通知吗？")
    assert not style.good_news("如果我面试成功了，你会怎么庆祝？")


@pytest.mark.parametrize("text,unfounded", [
    ("我回来啦。", "我刚把今天的文件收好。"),
    ("我终于通过面试了。", "你肯定熬了不少夜。"),
    ("外公走了，以前总嫌他剥橘子慢。", "剥得慢，是因为想让你吃得更甜。"),
    ("我家猫昨天去世了。", "它走之前最后一次蹭你是什么时候？"),
    ("我家狗昨天去世了。", "你抱着它的小垫子坐了很久吧。"),
])
def test_no_fictional_shared_history_or_intrusive_questions(text, unfounded):
    assert style.reconsider(unfounded, text, [], sensitive=style.delicate(text), listening=False, context={})


def test_delivery_only_clause_does_not_replace_the_topic():
    assert style.spoken_topic("今天好累。你可以小声一点跟我说话吗？") == "今天好累。"
    assert style.spoken_topic("能小声一点吗？") == "能小声一点吗？"
    assert style.spoken_topic("我想听你小声说一句晚安。") == "我想听你小声说一句晚安。"


@pytest.mark.parametrize("line,retry", [
    ("三个月没白费，你居然真的连起来了！", True),
    ("没想到你也能弹完整首！", True),
    ("连你都能做到呀。", True),
    ("哇，三个月的汗水终于开出了花！", True),
    ("三个月练下来，整首曲子连起来啦！来，击个掌！", False),
    ("练到整首都能连起来，真替你高兴！", False),
    ("哇，居然还有第二个好消息！", False),
    ("你喜欢的这首曲子叫《你竟然也会唱》，对吗？", False),
])
def test_good_news_celebrated_without_questioning_ability(line, retry):
    text = "好消息！练了三个月的曲子终于能一口气弹完了。击个掌吧！"
    assert style.good_news(text)
    assert bool(style.reconsider(line, text, [], sensitive=False, listening=False, context={})) is retry


def test_hand_offered_in_the_present():
    def retry(line):
        return style.reconsider(line, "有点累，想牵一会儿手。", [], sensitive=True, listening=False, context={})
    assert retry("手给你，随时都在。")
    assert retry("我随时陪着你。")
    assert not retry("好呀，手给你，咱们歇会儿。")
    assert not retry("你随时可以松手呀。")


def test_instructions_to_speak_softly_are_not_stage_directions():
    q = "你能再温柔一点和我打个招呼吗？"
    assert style.requested_tone(q) == "会心"
    assert style.spoken_topic(q) == "跟我打个招呼吧。"
    assert style.spoken_topic("能不能用俏皮的语气跟我打个招呼？") == "跟我打个招呼吧。"
    for longer in ["你能温柔一点跟小华打个招呼吗？", "你能温柔一点跟我打个招呼吗？我叫小张。"]:
        assert style.spoken_topic(longer) == longer
    for answer, retry in [("好呀，轻轻说声：今天见到你真好。", True), ("今天见到你真好呀。", False)]:
        assert bool(style.reconsider(answer, q, [], sensitive=False, listening=False, context={})) is retry
    q = "好消息！我养的花开了。"
    assert not style.reconsider("你的花开啦！", q, [], sensitive=False, listening=False, context={})
