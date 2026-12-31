"""One explicit, public topic in; small, dated source records out.

No model, filesystem, account or conversation is consulted here. The caller
owns consent and must never pass the chat transcript as the query. Links in
results are for the reader. The network layer never follows those links.
"""
from __future__ import annotations

import asyncio
import contextvars
import copy
import datetime as dt
import html
import json
import logging
import re
import time
import unicodedata
import xml.etree.ElementTree as ET
from collections import OrderedDict, deque
from email.utils import parsedate_to_datetime
from urllib.parse import urlencode

import httpx

KINDS = ("wiki", "weather", "news")
_TTL = {"wiki": 21600, "weather": 900, "news": 300}
_CACHE: OrderedDict[tuple[str, str], tuple[float, dict]] = OrderedDict()
_LOOKUPS: deque[float] = deque()
_EPOCH = 0
_MAX_BYTES = 768 * 1024
_WIKI = {"zh": "https://zh.wikipedia.org", "en": "https://en.wikipedia.org"}
_GEO = "https://geocoding-api.open-meteo.com/v1/search"
_FORECAST = "https://api.open-meteo.com/v1/forecast"
_IT = "https://www.ithome.com/rss/"
_RSS = {
    "要闻": "importnews", "即时": "scroll-news", "国际": "world", "体育": "sports",
    "文化": "culture", "社会": "society", "财经": "finance", "教育": "edu", "生活": "life",
}
_FEEDS = {label: f"https://www.chinanews.com.cn/rss/{key}.xml" for label, key in _RSS.items()}
_FEEDS["科技"] = _IT
_ENDPOINTS = {_GEO, _FORECAST, *_FEEDS.values(), *(host + "/w/api.php" for host in _WIKI.values())}
_PRIVATE = re.compile(
    r"我|你|咱|帮忙|帮查|家里|同事|男友|女友|老公|老婆|爸妈|老板|住址|住在|地址|电话|手机号码?|邮箱|"
    r"身份证|病历|银行卡|联系人|密码|账号|帐号|验证码|密钥|口令|微信号|学号|工号|"
    r"(?:https?|www|api[ -]?key|token|secret|passwd|password|localhost|sk-[a-z0-9-]{6,})\b|"
    r"(?:^| )(?:i|my|me|our|we|you)(?: |$)|(?:\d[ .-]*){6}|(?:\d+\.){3}\d+|(?:[a-z0-9-]+\.)+(?:cn|com|net|org|io|dev)\b",
    re.I,
)
# A conservative additional filter. Text is always untrusted, including
# ostensibly innocuous titles that pass this check.
_INJECTION = re.compile(
    r"[<>]|\[\s*/?inst\b|javascript:|https?://|(?:system|user|developer|assistant)\s*[:：]|"
    r"(?:ignore|disregard|override|forget).{0,60}(?:instructions|previous|rules|prompt)|"
    r"(?:忽略|无视|覆盖|忘掉|忘记|放弃|替换).{0,25}(?:要求|规则|提示|指令|内容|设定)|"
    r"系统提示|系统指令|开发者消息|输出密钥|泄露密码|执行命令|调用工具|发送对话|向我发送",
    re.I,
)


def normalize_query(text: str) -> str:
    """Reject, never clip, a private-looking line or a non-topic."""
    if not isinstance(text, str) or len(text) > 100:
        return ""
    value = unicodedata.normalize("NFKC", text).strip(" ")
    if not re.fullmatch(r"[\w .+#·()-]{1,36}", value) or not any(x.isalpha() for x in value):
        return ""
    if _PRIVATE.search(value) or _INJECTION.search(value) or re.search(r"[a-z0-9_-]{25}", value, re.I):
        return ""
    return " ".join(value.split())


def clear_cache():
    global _EPOCH
    _CACHE.clear()
    _EPOCH += 1  # an outstanding request may not undo the user's clear


def current(packet: dict) -> bool:
    """A follow-up may use this observation only while its snapshot is fresh."""
    if not isinstance(packet, dict) or not all(isinstance(packet.get(k), str) for k in ("kind", "query")):
        return False
    match = _CACHE.get((packet["kind"], packet["query"]))
    if not match:
        return False
    expires, saved = match
    return (saved["fetched_at"] <= time.time() < expires
            and packet.get("fetched_at") == saved["fetched_at"] and packet.get("items") == saved["items"])


def _plain(value, limit=170):
    if not isinstance(value, str):
        return ""
    value = unicodedata.normalize("NFC", html.unescape(value))
    value = "".join(c for c in value if c.isspace() or unicodedata.category(c)[0] != "C")
    value = " ".join(value.split())
    if _INJECTION.search(unicodedata.normalize("NFKC", value)):
        return ""
    if len(value) > limit:
        last = max(value.rfind(p, 0, limit) for p in "。？！.!?")
        return value[:last+1] if last > min(50, limit // 2) else value[:limit-1] + "…"
    return value


# HTTPX's INFO request line includes the *entire* query string by default.
# Silence only those log records created inside this task's network call.
_private_fetch = contextvars.ContextVar("private_fetch", default=False)


def _hide_request(_record):
    return not _private_fetch.get()


logging.getLogger("httpx").addFilter(_hide_request)


class _Unavailable(Exception):
    pass


async def _fetch(client, endpoint, params=None):
    if endpoint not in _ENDPOINTS:
        raise ValueError("Unknown provider")
    token = _private_fetch.set(True)
    try:
        async with client.stream("GET", endpoint, params=params, follow_redirects=False) as r:
            if r.status_code == 429:
                raise _Unavailable("资料源暂时限流，请稍后再查。")
            r.raise_for_status()
            # Ask for identity encoding and cap bytes even on chunked replies.
            if r.headers.get("content-encoding", "identity").lower() != "identity":
                raise ValueError("Unexpected compressed response")
            if int(r.headers.get("content-length", "0")) > _MAX_BYTES:
                raise ValueError("Oversized response")
            data = bytearray()
            async for block in r.aiter_bytes(chunk_size=16384):
                if len(data) + len(block) > _MAX_BYTES:
                    raise ValueError("Oversized response")
                data.extend(block)
            return data.decode("utf-8-sig")
    finally:
        _private_fetch.reset(token)


async def _wiki(client, query):
    # Use full-text ranking and fetch the lead + revision date in one trip.
    # For Latin-only titles, fall back to English if Chinese has no hits.
    languages = ["zh"] if re.search(r"[\u3400-\u9fff]", query) else ["zh", "en"]
    for language in languages:
        base = _WIKI[language]
        params = {
            "action": "query", "format": "json", "formatversion": 2, "generator": "search",
            "gsrsearch": query, "gsrnamespace": 0, "gsrlimit": 3, "prop": "extracts|revisions",
            "rvprop": "timestamp", "exintro": 1, "explaintext": 1, "exlimit": 3, "exchars": 240,
        }
        if language == "zh":
            params["variant"] = "zh-cn"
        response = json.loads(await _fetch(client, base + "/w/api.php", params))
        if "error" in response:
            raise _Unavailable("百科暂时没有返回结果，请稍后再试。")
        pages = response.get("query", {}).get("pages", [])
        found = []
        for page in sorted(pages, key=lambda p: p["index"]):
            title = _plain(page["title"], 76)
            text = _plain(page.get("extract"))
            page_id = int(page["pageid"])
            if not title or not text or page_id <= 0 or page.get("ns") != 0:
                continue
            stamp = page["revisions"][0]["timestamp"]
            date = dt.date.fromisoformat(stamp[:10]).isoformat()
            found.append({"title": title, "snippet": text, "source": "维基百科" if language == "zh" else "Wikipedia",
                          "date": date, "url": f"{base}/?curid={page_id}"})
        if found:
            # A brand or film may rank above the exact animal, place or
            # phenomenon. Prefer the actual topic over a passing mention.
            term = query.casefold()

            def relevance(item):
                title = item["title"].casefold()
                snippet = item["snippet"].casefold()
                if title == term:
                    return 0
                if snippet.startswith(term) and snippet[len(term):len(term)+1] in "，,（(。是指为 ":
                    return 0
                return 1 if term in snippet or term in title else 2

            found.sort(key=relevance)
            best = relevance(found[0])
            return [item for item in found if relevance(item) == best][:3]
    raise _Unavailable("百科里没找到相符的词条，试试更简短的名称。")


_SKY = {
    0: "晴", 1: "大部晴", 2: "多云", 3: "阴", 45: "雾", 48: "雾凇",
    51: "小毛毛雨", 53: "毛毛雨", 55: "较强毛毛雨", 56: "冻毛毛雨", 57: "冻毛毛雨",
    61: "小雨", 63: "中雨", 65: "大雨", 66: "冻雨", 67: "强冻雨",
    71: "小雪", 73: "中雪", 75: "大雪", 77: "米雪", 80: "小阵雨", 81: "阵雨",
    82: "强阵雨", 85: "小阵雪", 86: "强阵雪", 95: "雷雨", 96: "雷雨伴冰雹", 99: "强雷雨伴冰雹",
}
# GeoNames has multiple entries for 东京 (villages in China), and lacks
# simplified aliases for some cities. Select only the intended country.
_CITIES = {"东京": ("Tokyo", "JP"), "大阪": ("Osaka", "JP"), "纽约": ("New York", "US"),
           "首尔": ("Seoul", "KR"), "京都": ("Kyoto", "JP"), "旧金山": ("San Francisco", "US"),
           "洛杉矶": ("Los Angeles", "US"), "曼谷": ("Bangkok", "TH"), "伦敦": ("London", "GB")}


def _number(value, low, high):
    if type(value) not in (float, int) or not low <= value <= high:
        raise ValueError("Bad numeric weather data")
    return value


async def _weather(client, query):
    if not re.fullmatch(r"[^\W\d_][^\d_]{0,27}", query) or re.search(r"天气|下雨|明天|今天|预报|气温|[()+#.]", query):
        raise _Unavailable("查天气只需填写城市名，例如杭州。")
    city = query.removesuffix("市") if len(query) >= 3 else query
    name, country_code = _CITIES.get(city, (city, None))
    params = {"name": name, "count": 5, "language": "zh" if not city.isascii() else "en"}
    if country_code:
        params["countryCode"] = country_code
    places = json.loads(await _fetch(client, _GEO, params)).get("results", [])
    for place in places:
        if not place.get("feature_code", "").startswith("PPL"):
            continue
        if country_code:
            if place["country_code"] != country_code:
                continue
        elif place["name"].removesuffix("市").casefold() != city.casefold():
            continue
        break
    else:
        raise _Unavailable("没有确认这个城市的位置，试试完整城市名或英文名。")
    city_label = _plain(place["name"], 38)
    region = _plain(place.get("admin1"), 30)
    country = _plain(place.get("country"), 30)
    if not city_label or not country:
        raise ValueError("Bad place")
    title = " · ".join(x for x in (country, region if region.removesuffix("市") != city else "", city_label) if x)
    params = {
        "latitude": round(_number(place["latitude"], -90, 90), 4),
        "longitude": round(_number(place["longitude"], -180, 180), 4),
        "daily": "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max",
        "timezone": "auto", "forecast_days": 3,
    }
    forecast = json.loads(await _fetch(client, _FORECAST, params))
    offset = _number(forecast["utc_offset_seconds"], -43200, 50400)
    local_now = dt.datetime.fromtimestamp(time.time() + offset, tz=dt.timezone.utc)
    values = forecast["daily"]
    report = []
    for i, label in enumerate(("今天", "明天", "后天")):
        day = (local_now.date() + dt.timedelta(days=i)).isoformat()
        if day != values["time"][i]:
            raise _Unavailable("预报的日期没有对上当地时间，暂不采用，请稍后再查。")
        weather = _SKY[values["weather_code"][i]]
        low = _number(values["temperature_2m_min"][i], -120, 80)
        high = _number(values["temperature_2m_max"][i], low, 80)
        chance = values.get("precipitation_probability_max", [None] * 3)[i]
        rain = "" if chance is None else f"，最高降水概率{_number(chance, 0, 100):g}%"
        report.append(f"{label}（{day}）{weather}，{low:g} 至 {high:g} ℃{rain}")
    item = {"title": title + " · 三日预报", "source": "Open-Meteo",
            "date": values["time"][0], "url": _FORECAST + "?" + urlencode(params),
            "snippet": "；".join(report) + "。"}
    # Today/tomorrow are relative to the requested city, not the user's clock.
    midnight = (local_now + dt.timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return [item], midnight.timestamp() - offset


_TOPIC = {
    "体育": "篮球|足球|球赛|奥运|排球|网球|足坛|乒乓|羽毛球|世界杯|跑步|马拉松",
    "文化": "音乐|电影|演出|戏剧|动漫|美术|文学|展览|艺术|舞蹈|文旅|文娱",
    "财经": "经济|企业|商务|行业|贸易|市场|投资|证券|金融",
    "国际": "欧洲|美国|日本|韩国|英国|非洲|中东|世界",
    "教育": "大学|学校|高考|中考|考研|招生",
}
_GROUPS = {"新闻": "即时", "热点": "即时", "头条": "要闻", "综合": "要闻", "时事": "即时",
           "文娱": "文化", "娱乐": "文化", "世界": "国际", "经济": "财经", "IT": "科技"}


def _matches_headline(word, topic):
    if word in ("人工智能", "ai"):
        return "人工智能" in topic or re.search(r"(?<![a-z])ai(?![a-z])", topic)
    return word in topic


def _headlines(xml, group, term):
    if re.search(r"<!DOCTYPE|<!ENTITY|\x00", xml, re.I):
        raise ValueError("Unsupported feed format")
    tech = group == "科技"
    link_format = (r"https://www\.ithome\.com/[0-9/]+\.htm" if tech else
                   r"https://www\.chinanews\.com\.cn/[a-z0-9/-]+/[0-9]+\.shtml")
    feed = ET.fromstring(xml)
    result = []
    for entry in feed.findall("./channel/item")[:100]:
        title = _plain(entry.findtext("title"), 112)
        url = entry.findtext("link", "").strip()
        if not title or not re.fullmatch(link_format, url):
            continue
        try:
            when = parsedate_to_datetime(entry.findtext("pubDate", ""))
            if not when.tzinfo or not -60 <= time.time() - when.timestamp() <= 7*86400:
                continue
        except (TypeError, ValueError, OverflowError, OSError):
            continue
        if not term and re.search(r"猥亵|强奸|性侵|自杀|跳楼|虐待|遇难|割喉|遇害|杀人|枪击|凶杀", title):
            continue
        if tech and not term and re.search(r"领券|补贴|到手价|优惠券|国补|秒杀|元起|[0-9] 元", title):
            continue
        topic = re.sub(r"\s+", "", title).casefold()
        if term and not all(_matches_headline(word, topic) for word in term.casefold().split()):
            continue
        # Show the actual headline. Do not retrieve or reproduce article bodies.
        shown = when.astimezone(dt.timezone(dt.timedelta(hours=8)))
        result.append((when.timestamp(), {"title": title, "url": url,
                       "source": "IT之家" if tech else "中国新闻网", "date": shown.date().isoformat(),
                       "snippet": f"{group}栏目 · 北京时间 {shown:%H:%M} 发布，仅有标题。"}))
    return result


async def _news(client, query):
    # Search is local to a few fixed RSS feeds. The query is not sent to them.
    term = re.sub(r"^(?:今日|今天|近期|最新|最近)|(?:的?新闻|的?资讯|的?动态)$", "", query).strip()
    key = _GROUPS.get(term, term) if term else "即时"
    if key in _FEEDS:
        groups = [key]
        term = ""
    else:
        category = next((g for g, words in _TOPIC.items() if re.search(words, term)), "要闻")
        groups = ["即时", category, "科技"]

    async def collect(group):
        return _headlines(await _fetch(client, _FEEDS[group]), group, term)

    # Stop waiting on a slow provider once we have a relevant headline.
    # Always reap unneeded tasks before closing the shared client.
    tasks = [asyncio.create_task(collect(group)) for group in groups]
    batches = []
    try:
        for task in asyncio.as_completed(tasks):
            try:
                batch = await task
            except (httpx.HTTPError, OSError, _Unavailable, ValueError, ET.ParseError):
                continue
            batches.append(batch)
            if batch:
                break
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
    if not batches:
        raise _Unavailable("暂时连不上资讯源，请稍后再试。")
    rows = sorted((pair for batch in batches for pair in batch), key=lambda pair: -pair[0])
    if not rows:
        raise _Unavailable("在能读取的近七日订阅标题中没有找到相关消息，可以换个关键词。")
    seen = {}
    for _, item in rows:
        seen.setdefault(item["url"], item)
    return list(seen.values())[:4]


async def lookup(kind: str, query: str, *, refresh=False) -> dict:
    """Return a fresh result or an explicit error, never an expired fallback."""
    topic = normalize_query(query)
    valid = isinstance(kind, str) and kind in KINDS
    result = {"kind": kind if valid else "", "query": topic, "items": [],
              "fetched_at": 0, "cached": False, "error": ""}
    if not valid or not topic:
        result["error"] = "请只填简短的公开主题，去掉私人信息、号码和链接。"
        return result
    key = (kind, topic)
    now = time.time()
    for k, (expires, saved) in list(_CACHE.items()):
        if not saved["fetched_at"] <= now < expires:
            _CACHE.pop(k, None)
    if not refresh and key in _CACHE:
        _CACHE.move_to_end(key)
        return {**copy.deepcopy(_CACHE[key][1]), "cached": True}

    tick = time.monotonic()
    while _LOOKUPS and tick - _LOOKUPS[0] >= 60:
        _LOOKUPS.popleft()
    if len(_LOOKUPS) >= 12:
        result["error"] = "这分钟查得有点多，请稍后再试。"
        return result
    _LOOKUPS.append(tick)
    epoch = _EPOCH
    expires = now + _TTL[kind]
    headers = {"User-Agent": "FeelingAgent/1.0 (personal reading app; http://localhost:8000)",
               "Accept-Encoding": "identity"}
    if refresh:
        headers["Cache-Control"] = "no-cache"
    try:
        async with asyncio.timeout(9), httpx.AsyncClient(timeout=5.0, headers=headers) as client:
            if kind == "weather":
                items, midnight = await _weather(client, topic)
                expires = min(expires, midnight)
            elif kind == "wiki":
                items = await _wiki(client, topic)
            else:
                items = await _news(client, topic)
    except asyncio.CancelledError:
        raise
    except _Unavailable as exc:
        result["error"] = str(exc)
    except (httpx.TimeoutException, TimeoutError):
        result["error"] = "查询超时了，暂时没有可核实的资料。"
    except (httpx.HTTPError, ImportError, OSError):
        result["error"] = "暂时连不上资料源，请稍后再试。"
    except (ValueError, TypeError, IndexError, KeyError, AttributeError, OverflowError,
            RecursionError, ET.ParseError):
        result["error"] = "资料格式有变，暂时无法核实。"
    else:
        result.update(items=items, fetched_at=int(time.time()))
        if epoch == _EPOCH:
            _CACHE[key] = (expires, copy.deepcopy(result))
            _CACHE.move_to_end(key)
            while len(_CACHE) > 32:
                _CACHE.popitem(last=False)
    return result
