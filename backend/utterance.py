"""Separate a direct request from reported dialogue, without changing the transcript."""
import re

_QUOTED = re.compile(r"[“「《‘『][^”」》’』]+[”」》’』]|\"[^\"\n]+\"")
_REPORTED = re.compile(r"(?:他|她|领导|妈|爸|朋友|老师|同事|老板|经理|家人|医生|对象|有人|对方|姐|哥|闺蜜|客户|教练|店员|售货员|同学|室友|家长|长辈)(?:总|当时|刚才|今天|就|还|又)?(?:让我|跟我说|对我说|叫我|说)[：:，, ]*")

_INDIRECT = re.compile(r"^(?:让我|叫我|要我)(?:别|不要|不用)")


def direct_request(text):
    """Quoted names, titles and speech cannot themselves control the room."""
    clean = re.sub(r"\s+", "", _QUOTED.sub("…", text))
    direct = []
    # Keep the first clause after "她说，" with the speaker. The user
    # can explicitly redirect the companion in a subsequent sentence.
    for sentence in re.split("[。；！;!]", clean):
        skip = False
        for part in re.split("[，,]", sentence):
            said = _REPORTED.search(part)
            own = part[:said.start()] if said else part
            if own and not (skip or _INDIRECT.match(own)):
                direct.append(own)
            skip = bool(said and said.end() == len(part))
    return "，".join(direct)

