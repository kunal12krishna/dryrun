# expected: n^3
# note: n is the number of vertices
# constraints:
# 2 <= n <= 100
def all_pairs(n: int) -> int:
    INF = float('inf')
    d = [[0 if i == j else (1 if abs(i - j) == 1 else INF) for j in range(n)] for i in range(n)]
    for k in range(n):
        for i in range(n):
            for j in range(n):
                if d[i][k] + d[k][j] < d[i][j]:
                    d[i][j] = d[i][k] + d[k][j]
    return int(d[0][n - 1])
