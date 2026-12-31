"""Offline checks for reading consent and source selection across turns."""
import asyncio
import json
import time

import pytest

from backend import knowledge, reading


def packet(kind):
    topics = {"weather": "杭州", "news": "科技", "wiki": "极光"}
    count = 4 if kind == "news" else 1
    items = [{"title": f"资料{i}", "date": "2026-12-30", "snippet": f"正文{i}"} for i in range(1, count+1)]
    return {"query": topics[kind], "kind": kind, "items": items, "fetched_at": int(time.time())}


@pytest.fixture
def snapshot(monkeypatch):
    def ready(kind):
        item = packet(kind)
        monkeypatch.setattr(knowledge, "current", lambda value: value == item)
        return {"packet": item, "until": time.monotonic() + 120}
    return ready


@pytest.mark.parametrize("kind, text", [
    ("weather", "那上海明天呢？"), ("weather", "那明天上海会下雨吗？"),
    ("weather", "后天在北京要带伞吗？"), ("weather", "那北京市天气怎么样？"),
    ("weather", "那杭州和南京明天比较呢？"), ("weather", "那大后天呢？"),
    ("weather", "这几天的心情不太好"), ("weather", "为什么人会做梦？"),
    ("weather", "这道题怎么做？"), ("weather", "还记得我叫什么吗？"),
    ("weather", "重新查查杭州天气"), ("weather", "帮我刷新天气预报"),
    ("weather", "不用查天气了"), ("news", "明天北京的天气"),
    ("news", "那明天杭州天气呢？"), ("news", "换个话题，国际新闻呢？"),
    ("news", "第五条呢"), ("news", "第0条怎么样？"), ("news", "第一个项目我做完了"),
    ("wiki", "今天的体育新闻呢？"), ("wiki", "为什么人会做梦？"),
    ("wiki", "那我该怎么办？"), ("wiki", "不想听了，重新聊。"),
])
def test_wrong_topic_clears_snapshot(snapshot, kind, text):
    shelf = snapshot(kind)
    assert reading.related(shelf, text) is None
    assert not shelf


@pytest.mark.parametrize("text", [
    "那明天呢？", "明天天气怎么样？", "后天呢？", "那明天要带伞吗？",
    "我明天出门需要带伞吗？", "那杭州后天的预报呢？", "明天还会下雨吗？",
    "今晚温度几度？", "明后天的降雨概率呢？", "这几天哪天适合出门？",
    "杭州市这三天哪天降水概率最大？", "那明天天气预报的最低气温是多少？",
])
def test_same_city_without_new_network_permission(snapshot, text):
    shelf = snapshot("weather")
    assert reading.related(shelf, text) is shelf["packet"]


@pytest.mark.parametrize("kind,text", [
    ("wiki", "那它是怎么形成的？"), ("wiki", "极光还有哪些颜色？"),
    ("wiki", "为什么呢？"), ("news", "这条新闻的来源呢？"), ("news", "那篇报道呢？"),
])
def test_in_topic_followups(snapshot, kind, text):
    shelf = snapshot(kind)
    assert reading.related(shelf, text) is shelf["packet"]


def test_expiry_and_invalidation_are_independent(snapshot, monkeypatch):
    shelf = snapshot("news")
    shelf["until"] = time.monotonic()-1
    assert reading.related(shelf, "第三条呢") is None and not shelf
    shelf = snapshot("news")
    monkeypatch.setattr(knowledge, "current", lambda _: False)
    assert reading.related(shelf, "第三条呢") is None and not shelf


@pytest.mark.parametrize("question, expected", [
    ("第四条讲什么？", [4]), ("第4条呢？", [4]), ("最后一条呢？", [4]),
    ("第一条跟第四条有关系吗？", [1, 4]), ("刚才的资料里有什么新闻？", [1, 2, 3, 4]),
])
def test_evidence_uses_displayed_headline_numbers(snapshot, question, expected):
    shelf = snapshot("news")
    data = reading.related(shelf, question)
    assert data is shelf["packet"]
    facts = json.loads(reading.evidence(data, question, True).splitlines()[1])
    assert [row["序号"] for row in facts] == expected
    assert [row["标题"] for row in facts] == [f"资料{i}" for i in expected]


@pytest.mark.parametrize("kind, value, expected", [
    ("weather", " 杭州 ", "杭州"), ("weather", "New   York", "New York"),
    ("weather", "杭州天气", ""), ("weather", "明天要带伞", ""),
    ("news", " 科技 ", "科技"), ("wiki", "Ｆｏｏ　Bar", "Foo Bar"),
    ("wiki", "密码abc123", ""), ("wiki", "微信号", ""), ("wiki", "ＡＰＩ　ＫＥＹ", ""),
    ("wiki", "我有点紧张", ""), ("wiki", "https://example.com", ""),
    ("news", "a"*38, ""), ("other", "美国", ""), ([], None, ""), ("wiki", [] , ""),
])
def test_valid_before_writing_history(kind, value, expected):
    assert reading.valid(kind, value) == expected


def test_invalid_ticket_is_rejected_again_before_lookup(monkeypatch):
    async def no_network(*args, **kwargs):
        pytest.fail("Should not send rejected input")
    monkeypatch.setattr(knowledge, "lookup", no_network)
    result = asyncio.run(reading.consult(("wiki", "密码abc123", False), {}, no_network))
    assert result["error"] and result["query"] == "" and not result["items"]
