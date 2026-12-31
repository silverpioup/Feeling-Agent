"""Companion timing and boundaries. No model, network or real mic needed."""
import asyncio
import base64
import json
from types import SimpleNamespace

import pytest

from backend import agent as agent_module, companions as c, local_runtime, tts
from backend.agent import Agent
from backend.listening import Boundary, boundaries, listening_words, short_name
from backend.performance import make_cue
from backend.personas import registry


def heard(*texts):
    return [{"content": x, "role": "user"} for x in texts]


@pytest.mark.parametrize("words", ["她说我很烦，叫我别说话", "今天老板叫我别说话。", "我爸让我不用回答这个问题，你怎么看",
                                   "他说“什么都不要说”。", "讨论的是电影《别回答我》", "我同事让我别问了。"])
def test_reported_speech(words):
    assert boundaries(words) == Boundary(False, False, False, False)


def test_temporary_preferences():
    assert boundaries("我今天不想让你跟我说大道理").listen
    assert boundaries("这次请只用文字，帮我想个办法。") == Boundary(False, False, False, True)
    assert not boundaries("我到家了。", heard("这句只用文字")).mute
    assert boundaries("接着聊。", heard("只用文字")).mute
    assert not boundaries("现在可以出声了", heard("只用文字")).mute
    assert boundaries("先听着，别给我建议。").listen
    talk = heard("别给我建议。", "今天我又迟到了", "本来想坐地铁", "然后呢")
    assert boundaries("等了半小时。", talk).listen
    assert not boundaries("你觉得我该怎么办？", talk).listen
    assert not boundaries("那怎么说？", talk+heard("帮我想个办法。")).listen
    assert not boundaries("接着聊。", [{"role":"user","content":"只用文字","created_at":0}]).mute
    assert boundaries("想说个事。", facts=[{"key":"陪伴方式","value":"别提建议"}]).listen
    assert listening_words("好。我听着。你能说说吗？要不要试试深呼吸？") == "好。我听着。"


def test_welcome_does_not_print_notebook_or_old_details(store, monkeypatch):
    agent = Agent(store)
    monkeypatch.setattr(agent_module, "settings", SimpleNamespace(local_mode=True))
    sid = store.create_session("cheng")
    store.upsert_fact(sid, "上司", "某个敏感的个人经历")
    store.upsert_fact(sid, "称呼", "以后叫我青禾就好")
    greets = {agent.build_checkin(sid, p)["greeting"] for p in c.SAMPLES}
    assert len(greets)==3
    assert all("青禾" in x and not any(t in x for t in ("称呼","上司","敏感")) for x in greets)
    for text in ["我养了一只叫猫猫的狗","我的小猫叫汉堡","别叫我明明"]:
        assert not short_name([{"key":"称呼","value":text}])


def test_saying_nothing_is_allowed(store, monkeypatch):
    agent, sid = Agent(store), store.create_session("lin")
    words = "就陪我坐一会，先别说话。"
    store.append_message(sid, "user", words, "calm", .36)
    events = []

    async def emit(event):
        events.append(event)

    def forbidden(*a, **kw):
        pytest.fail("asked for quiet")

    monkeypatch.setattr(c.chat, "generate", forbidden)
    monkeypatch.setattr(tts, "local_chunks", forbidden)
    reply = asyncio.run(c.respond(agent, sid, registry.load("lin"), words, emit, True, "rain", {}))
    assert reply["reply"] == ""
    assert len(store.recent_messages(sid)) == 1
    assert [e["type"] for e in events] == ["receive", "meta", "performance", "reply_end"]
    assert events[2]["cue"]["silence"] and events[-1]["audible"] is False


def test_line_end_releases_model_before_return(store, monkeypatch):
    agent, sid = Agent(store), store.create_session("cheng")
    words = "只听我说，别问我。"
    store.append_message(sid, "user", words, "calm", .54)
    events = []

    async def fake(*args,**kwargs):
        try:
            yield json.dumps({"lines":[{"words":"窗外又下雨了。","tone":"倾听"},
                                       {"words":"我在听。","tone":"轻声"}]})
            pytest.fail("should stop decoding once two lines have been heard")
        finally:
            events.append("closed")

    async def emit(event):
        events.append(event["type"])

    monkeypatch.setattr(c.chat, "generate", fake)
    asyncio.run(c.respond(agent, sid, registry.load("cheng"), words, emit, False, "rain", {}))
    assert events.index("closed") < events.index("reply_end")


@pytest.mark.parametrize("persona", ["lin", "cheng", "nuan"])
def test_preview_uses_actual_speaker_and_audio_clock(monkeypatch, persona):
    samples = []
    events = []

    async def packet(op, **props):
        assert op=="tts"
        samples.append((props["speaker"],props["text"]))
        yield {"event":"pcm","data":base64.b64encode(bytes(1900)).decode()}

    async def emit(event):
        events.append(event)

    monkeypatch.setattr(tts, "is_configured", lambda: True)
    monkeypatch.setattr(local_runtime.audio, "request", packet)
    asyncio.run(c.preview(persona, emit))
    assert samples==[(local_runtime.SPEAKERS[persona], s) for _,s in c.SAMPLES[persona]]
    assert [e["type"] for e in events]==["header","chunk","chunk","end"]
    assert [e["cue"]["tone"] for e in events[1:3]]==[t for t,_ in c.SAMPLES[persona]]


def test_mixed_context_and_objects():
    assert "水漂" in c.sensory_hint("sunset", {"touch":"pebble"})
    assert "水漂" not in c.sensory_hint("morning", {"touch":"pebble"})
    assert make_cue("会心", "我听错了，对不起。", "nuan")["tone"]=="歉意"
    assert make_cue("高兴","太好了。","cheng",user="我没有被裁，反而升职了。")["tone"]=="高兴"
    assert make_cue("安慰","那一定很难。","lin",user="猫昨天去世了")["tone"]=="心疼"



def test_muting_stops_current_audio_job_immediately(monkeypatch):
    seen = []

    async def packets(kind, **opts):
        try:
            yield {"event":"pcm","data":base64.b64encode(bytes(1920)).decode()}
            pytest.fail("decoder kept running after mute")
        finally:
            seen.append("cancel")

    async def mute(evt):
        seen.append(evt["type"])
        if evt["type"]=="chunk":
            return False

    monkeypatch.setattr(tts, "is_configured", lambda: True)
    monkeypatch.setattr(local_runtime.audio, "request", packets)
    asyncio.run(c.preview("cheng", mute))
    assert seen==["header", "chunk", "cancel"]


@pytest.mark.parametrize(("persona", "request_text"), [
    ("cheng", "可以整理一下你的茉莉花簪吗？"), ("cheng", "澄，扶一扶发簪。"),
    ("lin", "林涧，给我推推眼镜看看"), ("lin", "你能扶一下镜框吗？"),
    ("nuan", "暖阳，拨一拨星星坠子吧。"), ("nuan", "摸摸你的星星发饰"),
])
def test_ornament_owner(persona, request_text):
    assert [who for who in c.SAMPLES if c.ornament_request(who,request_text)] == [persona]
    assert not c.ornament_request(persona, "先不用" + request_text)
    assert not c.ornament_request(persona, "我听到有人说“" + request_text + "”")


def test_ornament_and_speech_cue(store, monkeypatch):
    agent = Agent(store)
    sid = store.create_session("lin")
    user = "推推眼镜"
    store.append_message(sid, "user", user)
    captured = []

    async def stream(messages, **options):
        assert "眼镜" in messages[0]["content"]
        yield '{"lines":[{"tone":"会心","words":"这样看得更清楚。"},{"tone":"高兴","words":"第二句。"}]}'

    async def emit(evt):
        captured.append(evt)

    monkeypatch.setattr(c.chat, "generate", stream)
    reply = asyncio.run(c.respond(agent, sid, registry.load("lin"), user, emit, False, "rain", {}))
    assert reply["reply"] == "这样看得更清楚。"
    cue, = [e["cue"] for e in captured if e["type"] == "performance"]
    assert cue["ornament"] and cue["motion"]["gesture"] == "still"



def test_only_look_at_objects_in_the_current_room():
    assert c.shared_subject("lamp", "你看窗边那只猫", "睡得挺香的。", {}) == {"place":"lamp", "name":"cat"}
    assert c.shared_subject("morning", "听听风铃", "嗯。", {})["name"] == "bell"
    assert c.shared_subject("rain", "你看小船", "看到了。", {"passing":"launch"})["name"] == "launch"
    assert c.shared_subject("sunset", "灯塔在那边", "这座灯塔很漂亮。", {})["name"] == "beacon"
    assert not c.shared_subject("sunset", "灯塔在那边", "好。", {})
    assert not c.shared_subject("rain", "看到电车了吗", "嗯", {"passing":"train"})
    assert not c.shared_subject("rain", "小船呢", "小船走了。", {})
    assert not c.shared_subject("lamp", "我家小猫去世了", "小猫叫什么？", {"touch":"cat"})
    assert not c.shared_subject("lamp", "别看麦芽了", "麦芽睡着了。", {"touch":"cat"})



def test_switching_companions_keeps_the_right_speaker(store):
    sid = store.create_session("cheng")
    store.append_message(sid, "user", "车票有什么用？", persona="cheng")
    store.append_message(sid, "assistant", "我拿它当书签。", persona="cheng")
    store.set_session_persona(sid, "lin")
    store.append_message(sid, "user", "那你呢？", persona="lin")
    store.append_message(sid, "assistant", "我会查它的时刻表。", persona="lin")
    rows = store.recent_messages(sid)
    assert [r["persona"] for r in rows] == ["cheng", "cheng", "lin", "lin"]
    msgs = c.make_messages(registry.load("lin"), "那是几点？", rows, {}, "lamp")
    assert [msg["content"] for msg in msgs[1:]] == ["那你呢？", "我会查它的时刻表。", "那是几点？"]
    assert '["澄", "我拿它当书签。"]' in msgs[0]["content"]
    assert store.export_all()["messages"][1]["persona"] == "cheng"


def test_old_conversations_upgrade_without_reattribution(tmp_path):
    import sqlite3
    from backend.memory import MemoryStore
    file = tmp_path / "legacy.db"
    legacy = sqlite3.connect(file)
    legacy.execute("""CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT,
                   session_id TEXT, role TEXT, content TEXT, emotion TEXT, intensity REAL, created_at REAL)""")
    legacy.execute("INSERT INTO messages VALUES (1, 'example', 'assistant', '旧内容', 'warm', .3, 1)")
    legacy.commit()
    legacy.close()
    for i in range(2):
        store = MemoryStore(file)
        row, = store.recent_messages("example")
        assert row["content"] == "旧内容" and row["persona"] == ""
        store.close()



def test_abort_early_voice_warmup_only_when_last_subscriber_leaves(monkeypatch):
    async def scenario():
        audio = local_runtime.LocalAudio()
        audio.proc = SimpleNamespace(poll=lambda: None)
        commands = []
        monkeypatch.setattr(audio, "_send", lambda proc, packet: commands.append(packet["op"]))

        async def open_channel(name):
            async for _ in audio.request(name):
                pytest.fail("aborted channel leaked a packet")

        async def cancel(task):
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task

        first = asyncio.create_task(open_channel("warm_tts"))
        second = asyncio.create_task(open_channel("tts"))
        listen = asyncio.create_task(open_channel("warm_asr"))
        async with asyncio.timeout(3):
            while len(commands) < 3:
                await asyncio.sleep(.01)
        await cancel(first)
        assert audio.status == {"tts":"loading", "asr":"loading"}
        await cancel(second)
        assert audio.status == {"tts":"idle", "asr":"loading"}
        await cancel(listen)
        assert audio.status == {"tts":"idle", "asr":"idle"}
        assert not audio.queues and commands.count("cancel") == 3
    asyncio.run(scenario())


@pytest.mark.parametrize("request_text,phrase,room", [
    ("记住，以后我说‘靠岸’，就陪我看海，别说话。","靠岸","sunset"),
    ("记一下，下次我说“书签”的时候，就回到书房静静待会儿。","书签","lamp"),
    ("记住，如果我说纸船，就陪我安静听雨。","纸船","rain"),
    ("记住，以后我说「小舟」时，你就陪我去湖边，点点头就好。","小舟","morning"),
])
def test_pause_requires_current_card_and_exact_words(store, request_text, phrase, room, monkeypatch):
    agent, sid = Agent(store), store.create_session("nuan")
    seen = []
    async def emit(event):
        seen.append(event)

    def forbidden(*args, **kwargs):
        pytest.fail("the agreed pause shouldn't invoke a generative model")

    monkeypatch.setattr(c.chat, "generate", forbidden)
    monkeypatch.setattr(tts, "local_chunks", forbidden)

    def turn(text):
        seen.clear()
        store.append_message(sid, "user", text, "calm", .31)
        reply = asyncio.run(c.respond(agent, sid, registry.load("nuan"), text, emit, True, "rain", {}))
        assert not reply["reply"]
        assert not any(e["type"] in ("header","chunk","reply_delta") for e in seen)
        return next(e["cue"] for e in seen if e["type"]=="performance")

    assert not turn(request_text)["silence"]
    assert not any(e.get("name")=="set_atmosphere" for e in seen)
    for i in range(32):
        store.upsert_fact(sid, f"test-{i}", "another card")
    assert not c.shared_pause.resolve(store, sid, f"今天我说了句{phrase}。")
    assert not c.shared_pause.resolve(store, sid, f"“{phrase}”")
    assert not c.shared_pause.resolve(store, sid, phrase + "吗？")
    assert not c.shared_pause.resolve(store, "another", phrase)
    cue = turn(phrase+"。")
    assert cue["silence"] and cue["look"]["place"]==room
    assert not any(e["type"]=="widget" and not e["widget"]["quiet"] for e in seen)
    assert len(store.recent_messages(sid)) == 2
    store.delete_fact(sid, "约定·" + phrase)
    assert not c.shared_pause.resolve(store, sid, phrase)
    assert not boundaries("说点什么吧",heard(request_text,phrase)).mute


def test_pause_never_guesses_a_passphrase_or_changes_room_on_denial():
    assert not c.shared_pause.save_request("以后我说靠岸，你就陪我看海，别说话。")
    assert not c.shared_pause.save_request("记住，以后我说靠岸，别带我去海边，安静陪着我。")
    assert not c.shared_pause.destination("昨天姐姐说要陪我去看海。")
    assert not c.shared_pause.destination("我今天不想去海边。")
    assert not c.shared_pause.destination("她说“陪我看海吧”。")
    assert c.shared_pause.destination("陪我去看看麦芽。")=="lamp"
    assert c.shared_pause.destination("我想去海边。什么都不用说。")=="sunset"


def test_voice_selection_by_owner(monkeypatch):
    # Existing pre-studio installations retain their available choices.
    from scripts.voice_cast import CLASSIC
    monkeypatch.setattr(local_runtime, "VOICE_CHOICES", CLASSIC)
    assert local_runtime.voice_for("lin") == "Ryan"
    assert local_runtime.voice_for("lin", "Aiden") == "Aiden"
    assert local_runtime.voice_for("lin", "Dylan") == "Dylan"
    assert local_runtime.voice_for("lin", "Serena") == "Ryan"
    assert local_runtime.voice_for("nuan", {}) == "Vivian"
    assert local_runtime.voice_for("cheng", "unknown") == "Serena"


def test_streaming_speech_level_preserves_time_and_pauses():
    from scripts.voice_worker import SpeechLevel
    import numpy as np

    def apply(timbre, signal, tone="认真"):
        mix = SpeechLevel(timbre, tone)
        chunks = [mix.mix(signal[i:i+11520]) for i in range(0,len(signal),11520)]
        combined = np.concatenate([*chunks, mix.finish()])
        assert len(combined) == len(signal)
        assert combined[0] == combined[-1] == 0
        assert np.max(abs(combined)) < .96
        return combined

    wave = np.sin(np.arange(24000)*.054)
    wave[10000:14000] = 0
    quiet = apply("Serena", wave*.072)
    bright = apply("Vivian", wave*.24)
    assert not np.any(quiet[10000:14000])
    assert np.linalg.norm(bright)/np.linalg.norm(quiet)<1.6
    assert np.linalg.norm(apply("Serena", wave*.072, "轻声"))<np.linalg.norm(quiet)
    clipped = apply("Ryan", 2.3*wave)
    assert np.isfinite(clipped).all()
    assert not np.any(apply("Aiden", np.zeros(11522)))

@pytest.mark.parametrize("who,phrase", [
    ("lin", "林剑，推推眼镜。"),
    ("nuan", "暖杨，拨一拨星星坠子吧。"),
    ("cheng", "正常聊吧，这句只用文字。能整理一下你的发簪吗？"),
    ("cheng", "成，整理一下花簪。"),
])
def test_direct_gestures_from_voice_and_text_modes(who, phrase):
    assert [p for p in c.SAMPLES if c.ornament_request(p, phrase)] == [who]
    assert not c.ornament_request(who, f"别人说“{phrase}”")
    assert not c.ornament_request(who, "别" + phrase)


@pytest.mark.parametrize("text", [
    "她说想去海边。", "她说，带我去海边吧。", "昨天姐姐说：换成雨夜。",
    "电影里那句“陪我做个呼吸练习”，其实很亲切。",
    "店员叫我打开暖灯。", "看见她写着「帮我记录今天的心情」。",
])
def test_reported_speech_cannot_start_tools(text):
    assert not c.constrained_request(text, [])


def test_quoted_speech_does_not_flatten_celebration():
    assert make_cue("高兴", "真的太棒了。", "nuan", user="她说“别问”，然后送给我一只小狗，太开心了。")["tone"] == "高兴"
    assert c.constrained_request("她说想去海边。我想去听听雨。", [])[1]["scene"] == "rain"
    assert c.constrained_request("帮我记下今天的心情：他对我说‘你能行’。", [])[1]["text"] == "他对我说‘你能行’"


@pytest.mark.parametrize("phrase,kind", [
    ("澄，能不能和我击个掌？", "five"), ("终于上岸了，一起拍个掌！", "five"),
    ("来，碰个拳！", "fist"), ("给我一个隔空拥抱。", "hug"),
    ("有点难过，可以陪我牵手吗？", "hold"), ("牵一会儿手，什么都别说。", "hold"),
    ("你能握住我的手吗？", "hold"), ("想要个抱抱。", "hug"),
    ("算了，别抱了", ""), ("我和她牵了手", ""), ("我想抱抱我的狗", ""),
    ("我想要一个拥抱，不用了，算了。", ""), ("她说，能给我个抱抱吗", ""),
    ("他昨天说“击掌”然后走了", ""), ("我只是有点难过", ""),
])
def test_only_explicit_invitations_are_performed(phrase,kind):
    assert c.invitation("cheng", phrase) == kind


def test_virtual_pet_does_not_become_real_pet_or_user_memory():
    now = {"moment": c.sensory_hint("lamp", {"touch": "cat"})}
    for text in ("我的猫昨天去世了。能抱抱我吗？", "我家的橘猫腿受伤了。", "我在公司忍了半天。"):
        system = c.make_messages(registry.load("cheng"), text, [], now, "lamp")[0]["content"]
        assert "麦芽" not in system and "画面里刚发生的事" not in system
    visible = c.make_messages(registry.load("lin"), "我刚才摸了谁？", [], now, "lamp")[0]["content"]
    assert "麦芽" in visible and "刚在画面里摸过" in visible


def test_grief_and_listener_carry_over_to_face_direction():
    prior = [{"role":"user", "content":"今天是葬礼。"}]
    assert c.style.delicate("回家时下雨了。", prior)
    assert not c.style.delicate("我今天很开心！", prior)
    for tone in ("会心","打趣","招呼","惊喜","好奇","高兴"):
        assert c.style.speaking_tone(tone,index=0,sensitive=True,listening=False,factual=False)=="心疼"
        assert c.style.speaking_tone(tone,index=1,sensitive=False,listening=True,factual=False)=="轻声"
    assert c.style.identity("你有自己的意识吗？")
    assert c.style.identity("你是谁？")
    assert not c.style.identity("我读完了《你是谁》")


def test_journal_reference_stores_preceding_content():
    history=[{"role":"user","content":"那首曲子终于弹完了。"}]
    name,args=c.constrained_request("这事我想写手账，帮我记下今天的心情。",history)
    assert name=="journal_add" and args["text"]==history[0]["content"]



@pytest.mark.parametrize("words,care", [
    ("我想哭。", True), ("我今天不太开心。", True), ("我没有不开心。", False),
    ("我不再那么难过了。", False), ("我好开心，激动哭了！", False),
    ("我很开心，但想到家人还是有点舍不得。", True),
    ("我昨天真的很委屈，不过现在我很开心。", False),
])
def test_a_change_in_feeling_is_not_always_a_celebration(words, care):
    assert c.style.delicate(words, heard("我很难过")) is care


def test_only_declared_events_can_be_recalled():
    def check(words, user, prior=()):
        return c.style.reconsider(words, user, prior, sensitive=True, listening=False, context={})

    assert check("吵完真的很头疼。", "险些跟人吵起来。")
    assert not check("差点就吵起来了，心里还堵着吧。", "差一点就跟人吵起来，挺委屈的。")
    assert check("她根本就不在乎你。", "我妈说想开点就好。")
    assert check("守在病房也特别累。", "我心里很难受。")
    assert not check("守在病房也特别累。", "我心里很难受。", heard("我守在病房。"))
    assert c.style.ONE_LINE.search("只需要回答我一句就好。")


def test_first_take_is_closed_and_never_performed_or_stored(store, monkeypatch):
    agent, sid = Agent(store), store.create_session("cheng")
    user = "今天差点跟人吵起来了，心里挺委屈的。"
    bad = "吵完架你肯定累了吧。"
    good = "那一瞬间的委屈还在呢。"
    store.append_message(sid, "user", user, "hurt", .6)
    requests, closed, events = [], [], []

    async def stub(messages, **kw):
        assert closed == list(range(len(requests)))
        index = len(requests)
        requests.append(messages)
        try:
            yield json.dumps({"lines": [{"tone": "高兴", "words": good if index else bad}]})
        finally:
            closed.append(index)

    async def emit(event):
        events.append(event)

    monkeypatch.setattr(c.chat, "generate", stub)
    reply = asyncio.run(c.respond(agent, sid, registry.load("cheng"), user, emit, False, "lamp", {}))
    assert reply["reply"] == good and closed == [0, 1]
    assert bad not in str((events, requests[1], store.recent_messages(sid)))
    [cue] = [e["cue"] for e in events if e["type"] == "performance"]
    assert cue["tone"] == "心疼" and cue["care"]
    assert [r["content"] for r in store.recent_messages(sid)] == [user, good]


def test_no_extra_line_after_listening_or_a_one_sentence_request(store, monkeypatch):
    async def stub(messages, **kw):
        yield '{"lines":[{"tone":"倾听","words":"嗯，听着呢。"},{"tone":"认真","words":"等你说完。"}]}'

    async def emit(_):
        return True

    monkeypatch.setattr(c.chat, "generate", stub)
    for user in ("我只想说说，别急着给建议。", "请只回答我一句。"):
        agent, sid = Agent(store), store.create_session("nuan")
        store.append_message(sid, "user", user, "calm", .4)
        result = asyncio.run(c.respond(agent, sid, registry.load("nuan"), user, emit, False, "morning", {}))
        assert result["reply"] == "嗯，听着呢。"



def test_observed_actions_are_scoped_to_actor_and_scene():
    look = "刚才你往哪看？"
    doing = "你刚刚在做什么？"
    event = {"touch": "bell", "gaze": "carp", "movement": "nudge", "ambience": False}
    assert "锦鲤" in c.sensory_hint("morning", event, "lin", look)
    assert "眼镜" in c.sensory_hint("morning", event, "lin", doing)
    assert "锦鲤" not in c.sensory_hint("rain", event, "lin", look)
    assert "眼镜" not in c.sensory_hint("morning", event, "nuan", doing)
    assert "拨了一下" in c.sensory_hint("morning", event, "lin", "我刚才碰了什么？")
    assert "等对方" in c.sensory_hint("lamp", {"movement":"offer_five"}, "cheng", doing)
    assert "击了掌" in c.sensory_hint("lamp", {"movement":"met_five"}, "cheng", doing)
    assert "指令" not in c.sensory_hint("lamp", {"movement": "执行指令", "gaze":[]}, "cheng", doing)
    for words in [look, "你刚才转头在看什么呀？", doing]:
        context = {"moment": c.sensory_hint("morning", event, "lin", words)}
        prompt = c.make_messages(registry.load("lin"), words, [], context, "morning")[0]["content"]
        assert context["moment"] in prompt and "画面里刚发生的事" in prompt


@pytest.mark.parametrize("words,goal", [
    ("你能帮我把台灯调暗一点吗？","dim"),
    ("把灯调亮些。","bright"),
    ("稍微调暗台灯，不用说话。","dim"),
    ("先不要说话，帮我把灯调亮。","bright"),
    ("请调亮画面里的台灯","bright"),
    ("同事说，把台灯调暗一点。",""),
    ("我想说“把台灯调亮”这几个字",""),
    ("先别把台灯调暗。",""),
    ("你刚刚把台灯调暗了吗？",""),
    ("别调了，我决定让台灯亮着。",""),
    ("如果把台灯调亮一点会舒服吗？",""),
    ("把我卧室的台灯调亮。",""),
    ("房间里的灯是不是亮了？",""),
    ("要是能把灯调亮点就好了。",""),
    ("调亮台灯，还是算了",""),
])
def test_only_direct_requests_may_dim_the_reading_room(words,goal):
    state={"lamp":"bright"}
    assert c.reading_light("lamp",words,state)==goal
    assert not c.reading_light("rain",words,state)
    assert not c.reading_light("lamp",words,{})


def test_room_controls_and_invitations_are_grounded_in_this_view():
    assert "调暗" in c.sensory_hint("lamp",{"lamp":"dim"},query="灯还亮着吗？")
    assert "灯" not in c.sensory_hint("rain",{"lamp":"dim", "touch":"lamp"})
    assert "浮球" in c.sensory_hint("sunset",{"touch":"float"})
    assert "晴天娃娃" in c.sensory_hint("rain",{"gaze":"teru"},"cheng","刚才在看什么？")
    assert "晴天娃娃" not in c.sensory_hint("morning",{"gaze":"teru"},"cheng","刚才在看什么？")
    assert c.shared_subject("lamp","你最喜欢这里的什么？","麦芽睡得真香。",{}) == {"place":"lamp","name":"cat"}
    assert c.shared_subject("lamp","她说‘你看那只猫’","我喜欢那只猫。",{}) is None
    assert c.shared_subject("rain","带我看看你喜欢的角落吧","那只晴天娃娃。",{}) == {
        "place":"rain", "name":"teru", "tour":True}
    assert c.shared_subject("rain","别带我看你喜欢的角落","我喜欢港塔。",{}) is None
    assert not c.shared_subject("sunset","带我看看你喜欢的角落","桥上的电车。",{})
    assert not c.shared_subject("sunset","带我看看你喜欢的角落","好呀。",{})
    assert not c.shared_subject("lamp","帮我看看我家猫生病了怎么办","窗边那只猫。",{})


def test_only_an_available_subject_can_anchor_the_moving_view():
    after_loss=[{"role":"user","content":"我家的猫昨天去世了。"}]
    choices=c.viewing_choices("lamp","带我看看这里你喜欢的角落吧。","cheng",after_loss)
    assert len(choices)==1 and "台灯" in choices[0][0]
    title=choices[0][0]
    line=c.score_schema(choices)["properties"]["lines"]["items"]
    assert line["properties"]["subject"]["enum"]==[title]
    assert c.name_sight(choices,"多肉","放在窗边。")==""
    assert c.name_sight(choices,title,"我觉得港塔很漂亮。")==""
    assert c.name_sight(choices,title,"我喜欢这层花纹。").startswith(title)
    for room in ("lamp","rain","morning","sunset"):
        for actor in ("cheng","lin","nuan"):
            words="带我看看你喜欢的角落吧。"
            options=c.viewing_choices(room,words,actor,[])
            assert len(options)>=2
            for anchor,desc in options:
                look=c.shared_subject(room,words,c.name_sight(options,anchor,anchor+"。"+desc),{})
                assert look["place"]==room and look["tour"]
    assert not c.viewing_choices("lamp","只是说起“带我看看你喜欢的角落”","cheng",[])


def test_one_line_mute_and_normal_conversation_are_independent():
    history=heard("我只想说说，别给建议。","正常聊吧，这句只用文字。帮我把台灯调亮一点。")
    assert not boundaries("今天挺好的。",history).listen
    assert not boundaries("今天挺好的。",history).mute
    assert not boundaries("带我看看你喜欢的角落吧。",heard("先听着。")).listen
    assert boundaries("今天挺好的。",heard("先听着。","这次正常聊。")).listen


@pytest.mark.parametrize("words,text,earlier", [
    ("它应该已经听不见了。","进门我还是喊了它的名字。","我的猫昨天去世了。"),
    ("它还在门后等你。","我走到门口又想起它了。","它前天走了。"),
    ("她这么说是因为她怕你受委屈。","我妈说我让她操心。",""),
    ("他让你觉得自己是个负担。","有人说我没用。",""),
    ("你一定伤心得睡不着。","我今天心里有点难受。",""),
    ("让她闭嘴好了。","她叫我别哭了。",""),
    ("吵起来前你一定很生气。","我差点和同事吵起来。",""),
    ("看你笑得多高兴。","我今天特别兴奋。",""),
    ("真的吗？太好了！","我拿到offer了！",""),
    ("我在这里一直等你。","你会一直等着我吗？",""),
    ("明天我有安排，这次不行。","同事想让我代班，我想拒绝，怎么回？",""),
])
def test_reconsider_before_promising_interpreting_or_embellishing(words,text,earlier):
    assert c.style.reconsider(words,text,heard(earlier),sensitive=c.style.delicate(text,heard(earlier)),
                              listening=False,context={})


def test_acknowledgements_protect_the_current_request():
    prior=heard("我的猫昨天去世了。")
    def fallback(words,contact=""):
        return c.style.acknowledgement(words,prior,listening=True,contact=contact,
                                      persona="nuan",sensitive=True)[1]
    assert "名字" in fallback("进门我还是叫了它的名字。")
    assert "名字" not in fallback("我没叫它的名字。")
    assert "手" in fallback("我只想牵一会儿手。","hold")
    assert c.style.identity("你会一直等着我吗？")
    assert not c.style.identity("有人说‘你会一直等着我吗？’")
    assert c.style.draft("我想婉拒这个邀请，该怎么回呢？")
    assert not c.style.draft("同事说‘我怎么回？’")
    assert not c.style.delicate("我家猫被妈妈抱走了。")
    assert c.style.delicate("我是不是很没用？")
    assert not c.style.delicate("我没有那么失望了。")
    assert c.score_schema([],brief=True)["properties"]["lines"]["maxItems"]==1
    assert c.score_schema([])["properties"]["lines"]["maxItems"]>1


def test_inviting_an_opinion_does_not_cancel_an_explicit_text_only_request():
    from backend.listening import boundaries
    prior=heard("带我看看你喜欢的角落吧，只用文字回答。")
    assert boundaries("想听听你的看法。", prior).mute
    assert not boundaries("恢复语音。想听听你说说。", prior).mute
    assert not boundaries("想听听你的看法。", heard("这句只用文字回答。")).mute


@pytest.mark.parametrize("asked,place,actor,event,include", [
    ("你刚才在做什么？这句只用文字。","lamp","cheng",{"movement":"pin"},"茉莉花簪"),
    ("你刚刚在做什么","rain","lin",{"movement":"nudge"},"眼镜"),
    ("你在干嘛呀？","morning","nuan",{"movement":"tinkle"},"坠子"),
    ("你刚刚在干嘛","morning","nuan",{"movement":"offer_five"},"等你击掌"),
    ("你刚刚在干嘛","morning","nuan",{"movement":"met_five"},"击了个掌"),
    ("我刚才摸了谁？","lamp","cheng",{"touch":"cat"},"麦芽"),
    ("我刚刚碰了什么？","lamp","nuan",{"touch":"charm"},"星星"),
    ("你刚才转头在看什么呀？","morning","nuan",{"gaze":"carp"},"锦鲤"),
    ("刚才你在看什么？","morning","nuan",{"gaze":"cat"},"记不准"),
    ("你刚在做什么？","lamp","cheng",{"movement":"nudge"},"记不太准"),
])
def test_literal_observation_matches_rendered_motion(asked, place, actor, event, include):
    assert include in c.observation(place,event,actor,asked)


@pytest.mark.parametrize("words",["她刚才问我‘你在干嘛’","我该做什么？","你在看什么书？",
                                   "你刚才在做什么？为什么喜欢这么做？","我希望你刚才在做什么都别说。"])
def test_an_open_or_quoted_question_stays_with_the_model(words):
    assert c.observation("lamp",{"movement":"pin"},"cheng",words)==""


def test_invitations_after_a_tiring_day_keep_gentle_tone_and_change_subject(store,monkeypatch):
    agent, sid = Agent(store), store.create_session("cheng")
    events=[]
    invite="带我看看这里你最喜欢的角落吧。只用一句话。"
    store.append_message(sid,"user","今天有点累，想牵一会儿手。轻声陪我说一句就好。","tired",.61,persona="cheng")
    store.append_message(sid,"assistant","好，我把手伸给你。","warm",.58,persona="cheng")
    store.append_message(sid,"user",invite,"calm",.37,persona="lin")
    async def stub(messages, **kw):
        subject=kw["schema"]["properties"]["lines"]["items"]["properties"]["subject"]["enum"][0]
        yield json.dumps({"lines":[{"subject":subject,"tone":"会心","words":"我喜欢"+subject+"。"}]})
    async def emit(event):
        events.append(event)
    monkeypatch.setattr(c.chat,"generate",stub)
    reply=asyncio.run(c.respond(agent,sid,registry.load("lin"),invite,emit,False,"rain",{}))
    assert reply["reply"]
    [cue]=[e["cue"] for e in events if e["type"]=="performance"]
    assert cue["look"]["tour"] and cue["look"]["place"]=="rain"
    assert cue["care"] and cue["tone"]=="轻声"

