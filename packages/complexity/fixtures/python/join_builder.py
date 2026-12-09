# expected: n
# constraints:
# 1 <= s.length <= 10^5
# s consists of lowercase English letters.
def shout(s: str) -> str:
    parts = []
    for c in s:
        parts.append(c.upper())
    return "".join(parts)
