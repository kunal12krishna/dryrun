#include <bits/stdc++.h>
using namespace std;

template <typename T, typename Op>
struct SegTree {
    int n;
    vector<T> t;
    T identity;
    Op op;
    SegTree(int n_, T id, Op o) : n(1), identity(id), op(o) {
        while (n < n_) n <<= 1;
        t.assign(2 * n, identity);
    }
    void build(const vector<T>& a) {
        for (size_t i = 0; i < a.size(); i++) t[n + i] = a[i];
        for (int i = n - 1; i > 0; i--) t[i] = op(t[2 * i], t[2 * i + 1]);
    }
    void update(int i, T v) {
        for (t[i += n] = v; i > 1; i >>= 1) t[i >> 1] = op(t[i], t[i ^ 1]);
    }
    T query(int l, int r) const {  // [l, r)
        T resl = identity, resr = identity;
        for (l += n, r += n; l < r; l >>= 1, r >>= 1) {
            if (l & 1) resl = op(resl, t[l++]);
            if (r & 1) resr = op(t[--r], resr);
        }
        return op(resl, resr);
    }
};

struct Fenwick {
    vector<long long> f;
    explicit Fenwick(int n) : f(n + 1, 0) {}
    void add(int i, long long v) {
        for (++i; i < (int)f.size(); i += i & -i) f[i] += v;
    }
    long long sum(int i) const {  // prefix [0, i)
        long long s = 0;
        for (; i > 0; i -= i & -i) s += f[i];
        return s;
    }
    long long range(int l, int r) const { return sum(r) - sum(l); }
};

struct Point {
    long long x, y;
    bool operator<(const Point& o) const { return tie(x, y) < tie(o.x, o.y); }
    Point operator-(const Point& o) const { return {x - o.x, y - o.y}; }
    long long cross(const Point& o) const { return x * o.y - y * o.x; }
};

vector<Point> hull(vector<Point> pts) {
    sort(pts.begin(), pts.end());
    pts.erase(unique(pts.begin(), pts.end(), [](auto& a, auto& b) { return !(a < b) && !(b < a); }),
              pts.end());
    if (pts.size() < 3) return pts;
    vector<Point> h(2 * pts.size());
    int k = 0;
    for (int pass = 0; pass < 2; pass++) {
        int start = k;
        for (auto& p : pts) {
            while (k >= start + 2 && (h[k - 1] - h[k - 2]).cross(p - h[k - 2]) <= 0) k--;
            h[k++] = p;
        }
        k--;
        reverse(pts.begin(), pts.end());
    }
    h.resize(k);
    return h;
}

int main() {
    mt19937 rng(12345);
    int n = 1000;
    vector<long long> a(n);
    for (auto& x : a) x = rng() % 1000;
    auto mn = [](long long x, long long y) { return min(x, y); };
    SegTree<long long, decltype(mn)> st(n, LLONG_MAX, mn);
    st.build(a);
    Fenwick fw(n);
    for (int i = 0; i < n; i++) fw.add(i, a[i]);
    long long checksum = 0;
    for (int q = 0; q < 2000; q++) {
        int l = rng() % n, r = rng() % n;
        if (l > r) swap(l, r);
        r++;
        if (q % 3 == 0) {
            int i = rng() % n;
            long long v = rng() % 1000;
            fw.add(i, v - a[i]);
            a[i] = v;
            st.update(i, v);
        }
        checksum += st.query(l, r) * 31 + fw.range(l, r);
    }
    vector<Point> pts;
    for (int i = 0; i < 200; i++) pts.push_back({(long long)(rng() % 100), (long long)(rng() % 100)});
    cout << checksum << " hull " << hull(pts).size() << "\n";
}
