#include <bits/stdc++.h>
using namespace std;
int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n; cin >> n;
    vector<long long> a(n);
    for (auto& x : a) cin >> x;
    long long g = 0; for (auto x : a) g = gcd(g, x);
    bitset<64> b(a.back());
    stack<int> st; queue<int> q; deque<int> dq;
    for (int i = 0; i < 5; i++) { st.push(i); q.push(i); dq.push_front(i); }
    vector<int> id(5); iota(id.begin(), id.end(), 1);
    cout << accumulate(a.begin(), a.end(), 0LL) << ' ' << g << ' ' << b.count() << ' '
         << __builtin_popcountll(a.back()) << ' ' << st.top() << q.front() << dq.front() << ' '
         << id[4] << ' ' << fixed << setprecision(3) << sqrt(2.0) << '\n';
}
