# expected: n
# note: scales with the amount; the coin list stays small
# constraints:
# 1 <= coins.length <= 12
# 1 <= coins[i] <= 50
# 0 <= amount <= 10^4
class Solution:
    def coinChange(self, coins: List[int], amount: int) -> int:
        dp = [0] + [amount + 1] * amount
        for a in range(1, amount + 1):
            for c in coins:
                if c <= a and dp[a - c] + 1 < dp[a]:
                    dp[a] = dp[a - c] + 1
        return dp[amount] if dp[amount] <= amount else -1
