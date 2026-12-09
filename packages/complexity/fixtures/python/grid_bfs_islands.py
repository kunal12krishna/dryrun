# expected: n^2
# note: n is the grid's side length, so visiting every cell is n^2
# constraints:
# m == grid.length
# n == grid[i].length
# 1 <= m, n <= 300
# grid[i][j] is '0' or '1'.
class Solution:
    def numIslands(self, grid: List[List[str]]) -> int:
        rows, cols = len(grid), len(grid[0])
        seen = [[False] * cols for _ in range(rows)]
        islands = 0
        for r in range(rows):
            for c in range(cols):
                if grid[r][c] == '1' and not seen[r][c]:
                    islands += 1
                    seen[r][c] = True
                    q = deque([(r, c)])
                    while q:
                        x, y = q.popleft()
                        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                            if 0 <= nx < rows and 0 <= ny < cols and grid[nx][ny] == '1' and not seen[nx][ny]:
                                seen[nx][ny] = True
                                q.append((nx, ny))
        return islands
