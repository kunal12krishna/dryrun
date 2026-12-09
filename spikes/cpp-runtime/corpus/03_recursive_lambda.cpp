#include <bits/stdc++.h>
using namespace std;
int main() {
    int n = 7;
    vector<vector<int>> adj(n);
    vector<pair<int,int>> edges = {{0,1},{0,2},{1,3},{1,4},{2,5},{5,6}};
    for (auto [a, b] : edges) { adj[a].push_back(b); adj[b].push_back(a); }
    vector<int> sz(n);
    function<int(int, int)> dfs = [&](int u, int p) -> int {
        sz[u] = 1;
        for (int v : adj[u]) if (v != p) sz[u] += dfs(v, u);
        return sz[u];
    };
    dfs(0, -1);
    auto depth = [&](auto&& self, int u, int p) -> int {
        int best = 0;
        for (int v : adj[u]) if (v != p) best = max(best, 1 + self(self, v, u));
        return best;
    };
    for (int x : sz) cout << x << ' ';
    cout << "| depth " << depth(depth, 0, -1) << '\n';
}
