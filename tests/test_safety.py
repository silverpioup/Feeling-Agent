"""Safety layer v2 tests."""
from backend.safety import RateLimiter, crisis_response, detect, guard_reply


def test_detects_suicide_crisis():
    crisis = detect("我真的不想活了")
    assert crisis.active
    assert crisis.kind == "suicide"


def test_detects_self_harm():
    assert detect("我忍不住想划伤自己").kind == "self_harm"


def test_detects_harm_to_others():
    assert detect("我想和他同归于尽").kind == "harm_others"


def test_no_crisis_for_everyday_text():
    assert not detect("今天心情不太好").active


def test_crisis_response_has_hotline_and_action():
    reply, action = crisis_response("suicide")
    assert "12356" in reply
    assert action


def test_guard_blocks_method_instructions():
    safe, replaced = guard_reply("割腕的方法很简单，你听我说……")
    assert not safe
    assert "12356" in replaced


def test_guard_allows_normal_reply():
    safe, reply = guard_reply("我在听你说，先深呼吸一下。")
    assert safe
    assert reply == "我在听你说，先深呼吸一下。"


def test_rate_limiter():
    limiter = RateLimiter(capacity=2, refill_per_minute=0)
    assert limiter.allow("a")
    assert limiter.allow("a")
    assert not limiter.allow("a")
    assert limiter.allow("b")
