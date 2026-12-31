"""Local concert, stress relief and user-initiated actions."""
import asyncio
import json
from pathlib import Path

import pytest

from backend import companions, initiative, relaxation
from backend.agent import Agent
from backend.personas import registry


@pytest.mark.parametrize("q,expected", [
    ("来一首歌！", "sing"),
    ("我想听你唱一首安静的歌。", "sing"),
    ("我很累，可以唱首歌给我听吗？", "sing"),
    ("唱《窗台》", "sing"),
    ("给我唱一首《别的曲子》", "menu"),
    ("你会唱歌吗？", "menu"),
    ("你会跳舞吗？", "menu"),
    ("跳一支舞吧", "dance"),
    ("不要唱歌，只想看你跳舞。","dance"),
    ("唱跳", "both"),
    ("能边唱边跳吗？", "both"),
    ("你可以陪我唱歌跳舞吗？", "both"),
    ("想减压。", "menu"),
    ("帮我放松一下吧。", "menu"),
    ("今天真的好紧张，陪我松松肩吧。", "release"),
    ("我朋友说让我跳个舞。",""),
    ("她说“给我唱首歌”。", ""),
    ("如果你可以唱歌就好了。",""),
    ("我第一次唱歌得奖了。", ""),
    ("我喜欢唱歌。", ""),
    ("听我说，不做练习。",""),
    ("我想找人说说，别唱歌。",""),
    ("今天压力很大。",""),
    ("教我怎么跳舞。",""),
    ("你觉得我适合唱歌吗？",""),
    ("我今天和同学一起跳舞了。",""),
    ("帮我查一下唱歌比赛的消息。",""),
    ("你唱得不错，怎么练唱歌呀？",""),
    ("别给我唱歌，也不要跳舞。",""),
])
def test_action_requires_direct_request(q, expected):
    assert relaxation.requested(q,"cheng")==expected


@pytest.mark.parametrize("actor", ["cheng","lin","nuan"])
@pytest.mark.parametrize("text,mode,sound,muted", [
    ("给我唱首歌吧。","sing",True,False),
    ("唱一首歌。","menu",False,True),
    ("能边唱边跳吗？","both",True,False),
    ("静音，陪我跳个舞。","dance",True,True),
    ("能陪我活动肩膀吗？", "release", True,False),
])
def test_direct_performance_does_not_generate_chat_or_tts(store,monkeypatch,actor,text,mode,sound,muted):
    sid=store.create_session(actor)
    store.append_message(sid,"user",text,persona=actor)
    events=[]
    async def send(e):events.append(e)
    async def no_model(*a,**kw):
        pytest.fail("a direct request does not need the GPU")
        yield ""
    monkeypatch.setattr(companions.chat,"generate",no_model)
    result=asyncio.run(companions.respond(Agent(store),sid,registry.load(actor),text,send,sound,"rain",{}))
    assert result["model"]=="activity" and not result["reply"]
    assert [m["type"] for m in events]==["receive","activity","reply_end"]
    assert events[1]==dict(type="activity",mode=mode,silent=muted,owner=actor)
    assert len(store.recent_messages(sid))==1


def test_stress_suggestion_is_optional_and_not_repeated():
    def goals(q,prev="",**kw):
        prior=[dict(role="assistant",persona="lin",response_goal=prev)]
        return initiative.options("lin",q,prior,{},listening=kw.get("listen",False),care=True,private=kw.get("private",False)).goals
    text="我最近压力好大。"
    assert "邀放松" in goals(text)
    assert "邀放松" not in goals(text,prev="邀放松")
    assert "邀放松" not in goals(text,listen=True)
    assert "邀放松" not in goals(text,private=True)
    assert "邀放松" not in goals("我最近压力好大，不想做练习。")


def test_all_stems_and_mouth_tracks_cover_the_score():
    folder=Path(__file__).resolve().parents[1]/"frontend/assets/songs"
    scores=json.loads((folder/"score.json").read_text(encoding="utf-8"))
    assert set(scores)=={"cheng","lin","nuan"}
    for key,score in scores.items():
        expected=40*60/score["bpm"]
        assert len(score["words"])==len(score["rhythms"])==len(score["notes"])==4
        for text,at,notes in zip(score["words"],score["rhythms"],score["notes"]):
            assert len(text.replace("，",""))==len(notes)==len(at)-1
            assert at==sorted(at) and at[0]==0 and at[-1]<8.2
        for track in ["voice","band","lead"]:
            with (folder/(key+"-"+track+".flac")).open("rb") as f:
                header=f.read(26)
            assert header[:4]==b"fLaC"
            packed=int.from_bytes(header[18:26],"big")
            frames=packed & ((1<<36)-1)
            assert abs(frames/(packed>>44)-expected)<.001
        lips=json.loads((folder/(key+"-lips.json")).read_text())
        assert abs(len(lips)*.04-expected)<.041
        assert all(len(x)==7 and 0<=x[0]<=1 and all(0<=a<=1 for a in x[2:]) for x in lips)
        assert all(x[0]==0 for x in lips[:25])
        assert len([x for x in lips if x[0]>.2])>len(lips)*.35


def test_replay_uses_only_the_last_real_performance_of_this_role():
    active={"owner":"lin","piece":"both"}
    assert relaxation.replay("再来一次！",active,"lin")=="both"
    assert relaxation.replay("再来一次！",active,"cheng")==""
    assert relaxation.replay("再来一次！",{"owner":"lin","piece":"unknown"},"lin")==""
    assert "旧天线" in relaxation.recollect("你刚刚唱的是什么歌？",active,"lin")
    assert not relaxation.recollect("你刚刚唱的是什么歌？",active,"nuan")
    assert not relaxation.recollect("我有点难过。",active,"lin")
    assert not relaxation.replay("他说‘再来一次’",active,"lin")
    assert relaxation.requested("你能不能给我唱一首歌？","nuan")=="sing"


def test_open_ended_relief_gets_conversation_and_choice_not_surprise_audio(store,monkeypatch):
    async def script(*a,**kw):
        yield "[U/侧耳/倾听]我们一起松松肩，也可以只聊聊。"
    monkeypatch.setattr(companions.chat,"generate",script)
    sid=store.create_session("nuan")
    events=[]
    async def emit(evt):events.append(evt)
    q="今天很累，能陪我放松一下吗？"
    store.append_message(sid,"user",q,persona="nuan")
    result=asyncio.run(companions.respond(Agent(store),sid,registry.load("nuan"),q,emit,False,"rain",{}))
    assert result["reply"]
    assert any(m["type"]=="invitation" and m["name"]=="unwind" for m in events)
    assert not any(m["type"]=="activity" for m in events)


def test_known_repertoire_and_followup_context():
    q="你会唱什么歌？"
    assert "《旧天线》" in relaxation.about(q,"lin")
    assert not relaxation.requested(q,"lin")
    assert "《晴天口袋》" in relaxation.about("这首《晴天口袋》是谁唱的？","nuan")
    assert not relaxation.about("我今天很烦。","cheng")
    assert not relaxation.requested("我想和朋友聊聊这首歌。","nuan")
    assert not relaxation.requested("你这首歌叫什么？","cheng")


def test_invitation_does_not_require_explaining_stress():
    assert relaxation.check_invitation("你能具体说说工作压力有多大吗？")
    assert not relaxation.check_invitation("咱们一起松松肩，也可以坐着听首歌。")


def test_talk_only_does_not_ask_for_unwinding():
    from backend.listening import boundaries
    q="我只想先说给你听，先别唱歌跳舞，也不用给我建议。"
    assert boundaries(q).listen and not relaxation.requested(q,"lin")
    assert not boundaries("我只想听你唱歌。").listen
