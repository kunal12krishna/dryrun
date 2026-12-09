#include <bits/stdc++.h>
using namespace std;
#define int long long
const int MOD = 1e9 + 7;
class Solution {
public:
    int uniquePathsWithObstacles(vector<vector<signed>>& grid) {
        int m = grid.size(), n = grid[0].size();
        vector<vector<int>> dp(m, vector<int>(n, 0));
        for (int i = 0; i < m; i++)
            for (int j = 0; j < n; j++) {
                if (grid[i][j]) { dp[i][j] = 0; continue; }
                if (i == 0 && j == 0) { dp[i][j] = 1; continue; }
                dp[i][j] = ((i ? dp[i-1][j] : 0) + (j ? dp[i][j-1] : 0)) % MOD;
            }
        return dp[m-1][n-1];
    }
};
signed main() {
    vector<vector<signed>> g(60, vector<signed>(60, 0));
    g[3][4] = g[10][10] = 1;
    cout << Solution().uniquePathsWithObstacles(g) << "\n";
}
