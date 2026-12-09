#include <bits/stdc++.h>
using namespace std;
// LeetCode-style DFS down a 100000-node path: needs a deep call stack.
vector<vector<int>> adj;
long long dfs(int u, int p) {
    long long s = u;
    for (int v : adj[u]) if (v != p) s += dfs(v, u);
    return s;
}
int main() {
    int n = 100000;
    adj.assign(n, {});
    for (int i = 0; i + 1 < n; i++) { adj[i].push_back(i + 1); adj[i + 1].push_back(i); }
    cout << dfs(0, -1) << "\n";
}
