/* 驗算（docs/check.js）。最重要的一條：對的不能說錯、錯的不能說對；算不了的要說算不了。 */
"use strict";
const test = require("node:test"), assert = require("node:assert"), K = require("../docs/check.js");
function each(state, text) { text.trim().split("\n").forEach((l) => { const r = K.run(l); assert.equal(r.state, state, l + " → " + r.state + "：" + r.say); }); }

test("對的恆等式、微分方程、積分、極限都過", () => each("ok", `
代回：d(B0*exp(-x/L),x,2) = B0*exp(-x/L)/L^2 ; x>0
邊界：B0*exp(-0/L) = B0
代回：d(B0*cosh(x/L)/cosh(d/(2*L)),x,2) = B0*cosh(x/L)/cosh(d/(2*L))/L^2
代回：sin(x)^2+cos(x)^2=1
代回：(x+1)^2 = x^2+2x+1
x^2-1=(x-1)(x+1)
代回：exp(i*x) = cos(x)+i*sin(x)
代回：-hbar^2/(2*m)*d(sin(n*pi*x/a),x,2) = n^2*pi^2*hbar^2/(2*m*a^2)*sin(n*pi*x/a) ; n 是整數
代回：1/r^2*d(r^2*d(q/(4*pi*eps0*r),r),r) = 0
代回：d(J(0,x),x) = -J(1,x)
代回：d(r*d(K(0,r/L),r),r)/r = K(0,r/L)/L^2
代回：d((1-x^2)*d(P(3,x),x),x) = -12*P(3,x) ; -1<x<1
代回：int(P(2,x)*P(3,x),x,-1,1)=0
代回：int(P(3,x)^2,x,-1,1)=2/7
代回：int(x^2*exp(-a*x^2),x,-inf,inf) = sqrt(pi)/(2*a^(3/2))
代回：int(1/x^2,x,R,inf) = 1/R
代回：int(1/sqrt(x),x,0,1)=2
代回：int(ln(x),x,0,1)=-1
代回：int(1/(x^2+a^2)^(3/2),x,-inf,inf)=2/a^2
代回：int(exp(-x)*cos(k*x),x,0,inf)=1/(1+k^2)
代回：d(int(t^2,t,0,x),x)=x^2
代回：sum(x^n/n,n,1,inf) = -ln(1-x) ; 0<x<0.9
代回：sum(k,k,1,5)=15
極限：lim(B0*exp(-x/L),x,inf) = 0
極限：lim(1/(1+x/L),x,inf)=0
極限：lim(1/sqrt(x),x,inf)=0
極限：lim(sin(x)/x,x,0) = 1
極限：lim(coth(x)-1/x,x,0)=0
極限：lim((1+1/x)^x,x,inf) = exp(1)
極限：lim(1/(exp(h*f/(kB*T))-1)*h*f/(kB*T),h,0)=1`));

test("錯的抓得到，而且說得出哪一組數字不對", () => {
  each("bad", `
代回：d(B0*exp(-x/L),x,2) = B0*exp(-x/L)/L
代回：sqrt(x^2)=x ; x<0
代回：sin(2*x)=2*sin(x)
代回：int(exp(-a*x^2),x,-inf,inf) = pi/a
極限：lim(x/(1+x),x,inf)=0.99
極限：lim(3*x^2/(2*x^2+5),x,inf)=1.49
單位：B0*exp(-x) -> T ; B0=T, x=m
單位：B0*x -> T ; B0=T, x=m
單位：x+t -> m ; x=m, t=s
數值：B0*exp(-x/L) = 0.0535 ; B0=0.1, x=100 nm, L=50 nm`);
  assert.match(K.run("代回：sin(2*x)=2*sin(x)").say, /^x=\S+ 時，左邊是 .+，右邊是 /);
});

test("在某一點比：邊界條件寫成 ; x=0、; r=a", () => {
  const say = (l) => K.run(l).state;
  ["邊界：B0*exp(-x/L) = B0 ; x=0", "邊界：V0*(a/r)+C = V0+C ; r=a, a>0", "代回：d(A*sin(k*x),x) = A*k ; x=0", "邊界：B0*cosh(x/L)/cosh(d/(2*L)) = B0 ; x=d/2, L>0", "邊界：f*sin(n*pi*x/a)/f = 0 ; x=a, n=int"].forEach((l) => assert.equal(say(l), "ok", l));
  ["邊界：B0*exp(-x/L)+B0 = B0 ; x=0", "邊界：B0*cosh(x/L)/cosh(d/(2*L)) = B0 ; x=0", "邊界：V0*(a/r)^2 = V0*2 ; r=a"].forEach((l) => assert.equal(say(l), "bad", l));
  ["邊界：B0*exp(-x/L) = B0 ; x+1=0", "邊界：B0/x = B0 ; x=0", "邊界：B0*exp(-x/L) = B0 ; x=", "邊界：x*y = 3*y ; x=3, x<0"].forEach((l) => assert.equal(say(l), "none", l));
});

test("算不了、沒有意義的，說驗不了，不說對也不說錯", () => each("none", `
代回：B0 = B0
代回：E = V/d
代回：foo(x)=x
代回：x = = 2
代回：∇·E = ρ
代回：int(sin(x)/x,x,0,inf)=pi/2
代回：int(1/x,x,1,inf)=5
代回：sum(1/n^2,n,1,inf)=pi^2/6
極限：lim(sin(x),x,inf)=0
極限：lim(exp(x),x,inf)=0
單位：B0*x -> T ; B0=T
單位：B0 -> blah ; B0=T
數值：x = 3`));

test("單位和數值：常數沒給就用公認的值，而且會說", () => {
  each("ok", `
單位：sqrt(me/(mu0*n*e^2)) -> m ; n=1/m^3
單位：q/(4*pi*eps0*r^2) -> V/m ; q=C, r=m
單位：h/(2*e) -> Wb
單位：int(rho*x^2,x,0,R) -> C ; rho=C/m^3, R=m
數值：sqrt(me/(mu0*n*e^2)) = 17 nm ; n=1e29
數值：h/(2*e) = 2.07e-15 Wb
數值：m*c^2 = 511 keV ; m=9.109e-31 kg`);
  assert.match(K.run("數值：h/(2*e) = 2.07e-15 Wb").say, /h 用普朗克常數/);
});

test("自己的答案：寫法不同也算一樣", () => {
  assert.equal(K.same("B0*exp(-x/L)", "B(x) = B0/exp(x/L)").state, "ok");
  assert.equal(K.same("mu0 I/(2 pi r)", "mu0*I/(2*pi*r)").state, "ok");
  assert.equal(K.same("2*sin(x)*cos(x)", "sin(2x)").state, "ok");
  assert.equal(K.same("x^2", "x^3").state, "bad");
  assert.equal(K.same("???", "x").state, "none");
});

test("整題：有一個錯就不能說解出來了；全部算不了就是還沒驗過", () => {
  assert.equal(K.judge(["代回：1+1=2", "代回：foo(x)=1"]).state, "ok");
  assert.equal(K.judge(["代回：1+1=2", "代回：1+1=3"]).state, "bad");
  assert.equal(K.judge(["代回：foo(x)=1"]).state, "none");
  assert.equal(K.judge([]).state, "none");
});

test("奇怪的輸入不會當掉、不會卡住、不會執行文字裡的東西", () => {
  const t0 = Date.now();
  ["", "代回：", "代回：" + "(".repeat(5000) + "=1", "代回：" + "x+".repeat(4000) + "1=x", "代回：process.exit(1)=1", "代回：constructor(1)=1", "代回：__proto__=1", "代回：toString=x", "代回：sum(sum(sum(x,x,1,5000),y,1,5000),z,1,5000)=1", "代回：d(d(d(d(tan(tan(tan(tan(x)))),x,6),x,6),x,6),x,6)=1", "單位：", "數值：=；", "極限：lim(x)=0", null, undefined, 7].forEach((l) => { assert.ok(["ok", "bad", "none"].includes(K.run(l).state)); });
  assert.ok(Date.now() - t0 < 20000, "太久：" + (Date.now() - t0));
});
