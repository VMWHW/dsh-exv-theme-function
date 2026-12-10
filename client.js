window.__ModuleLoader__.load({
  id: 'dsh-exv-theme-function',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    /* 播放列表要浮在组件外面（做成可拖动悬浮窗），所以走 portal 挂到 body 上。 */
    const createPortal = (() => {
      try {
        const reactDom = require('react-dom');
        return reactDom && typeof reactDom.createPortal === 'function' ? reactDom.createPortal : null;
      } catch (error) {
        return null;
      }
    })();

    /* EXV Theme Function / 2026-12-06 / 0.1.0
       第一项功能：输入框下面那一栏右侧的「会话消耗余额」。
       - 常驻读数是普通字体，和同一栏的原生读数一样大；
       - 余额靠钱包余额的差分累计（每 15 秒采样一次，落 localStorage 的日账本）；
       - 近 7 天 token 汇总由宿主半边 /dsh-exv-fn/usage 扫本机会话日志聚合；
       - 面板上半部分只留本会话余额，下半部分是近 7 天余额（同款七段）+ 全量 token。
       这一份不碰画面：只加 dock 上的一颗读数与一个展开面板。 */

    const BUILD = '2026-12-10T13:02:00+08:00';
    window.__DSH_EXV_FN_BUILD__ = BUILD;

    const STYLE_ID = 'dsh-exv-fn-style';
    const LEDGER_KEY = 'dsh-exv-fn.ledger.v1';
    const SESSION_KEY = 'dsh-exv-fn.sessions.v1';
    const WEEK_CACHE_KEY = 'dsh-exv-fn.week.v1';
    const USAGE_ROUTE = '/dsh-exv-fn/usage';
    /* 本体（cyan-theme）的 HUD 组件扩展点：把定义 push 进这个数组再派发事件，
       本体就会负责 列表 / 定位 / 拖动 / 缩放 / 模式 / 持久化。 */
    const WIDGET_PLUGIN_EVENT = 'dsh-exv-widgets-changed';
    const DAY_MS = 24 * 60 * 60 * 1000;
    const WEEK_DAYS = 7;
    const SAMPLE_MS = 15000;
    const SESSION_CAP = 240;
    const DAY_CAP = 40;
    const AUDIO_KEY = 'dsh-exv-fn.audio.v1';
    /* 声音设置 v2（第39棒，vv 口径）：
       音量分两级——`master` 是绝对总音量（0~200%，100% 以上是额外增益），`*Volume` 是各部分百分比（0~100%），
       实际音量 = cue.gain × master% × 部分%。
       v1 的单个 `volume` 读取时按总音量兼容；v2 早期没有 `burpSound`，默认按开处理。 */
    const AUDIO_DEFAULTS = {
      v: 2,
      deductSound: true,
      burpSound: true,
      rechargeSound: true,
      master: 100,
      deductVolume: 100,
      burpVolume: 100,
      levelupVolume: 100,
    };
    const AUDIO_NUMERIC_KEYS = ['master', 'deductVolume', 'burpVolume', 'levelupVolume'];
    const AUDIO_NUMERIC_MAX = { master: 200, deductVolume: 100, burpVolume: 100, levelupVolume: 100 };
    const AUDIO_BOOL_KEYS = ['deductSound', 'burpSound', 'rechargeSound'];

            /* AUDIO-ASSETS BEGIN */
    const AUDIO_ASSETS = {
      eat1: 'data:audio/ogg;base64,T2dnUwACAAAAAAAAAABbCHRxAAAAAF+PD5gBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAAFsIdHEBAAAA+KxyHgE9T3B1c1RhZ3MMAAAATGF2ZjYxLjkuMTA3AQAAAB0AAABlbmNvZGVyPUxhdmM2MS4zMy4xMDIgbGlib3B1c09nZ1MABIw5AAAAAAAAWwh0cQIAAAAiQ0R9EFJWU1dWV05OSFNLQkFBPDB4gokL08ONQwwnLR0ZUkjQMJg6WKHtbm+xLio/ojlAuCekmafFWZoB99Ha6uUds24dxxkQRzaz1vGEbnjQ5BUj4i7jEZyisbaY3rHZwDBXzYifeIRLC+//xhwNQavCU6xq+tnXJNRAvtWTlKJoRxpfcqsuzc7z2T6fImJ/TjenAXo4Ol+DFgDnlqNIOB9ME3pD2oBxtlIZt3yZPIOz2tYBMmT5OT4WY9B4lCBKmk/keWQOtVUhWoCtW9gI+ULiCTOq4v0AARVXokQIRiby+wlYA+shN73ya21ACQ//Zts4ugEfUokNc+d2/BPPK+4d8fNE7GB0y6pXWj1lMXiE4wMUhdhzhZXyN4FjAzAEuMHoC+I8/bPsQjp7Ip1VLOe2ACwJ5OkoWTqyMajgGC4lbCBFvKRd4aR1InNE2v39m5gr/xUG3k+fIoe81VzBeDrVUyGwYniW8Xift7P6dNSLgPA2FfuEaJWWiSdnVVAO5R2/n8PmH3a/nfk4q2tYz3YHrEAHqA1EUPjL/N+F7jzIaxmE3w/B1KGczW/Ev+/y21LgQ+2/f+MXxhUDeJd1SLfPwUnCLGe6DOmis8fnOAgTai2j0S9XIgMPmSed3l9O2YDBM0AfZYW2L2R0QON5mRYcER0qAaO3irHno3zyl6lBPyX+dKpybb8gZaVHCCv6zTVceJfA2Jyw8ETOamOtiAbQdjkF20prIrkz8jMNNF+JHSDRWw0tl8hje1mM57+KAmyFLFpbVrYecG+JJHEfnqblvZKL8iXKX1k/zhH/VzOGeIWlVGGRehjGXuMwKlxOSts5+FI8Qtu63AmoPTdp7BkWC8A5UmHqAkZbLlzB1oIv4t2rRGmbJ0szmgqz2BBCP3T7rP1zzt0fNV95tXDreIV5vGbrhvTAXfj+OEy8WGYpKkneIpxbDoxKS0WXFxqQ3E94ljP13T+zVVhuGjwqismTDK41ECXaKrq4Azb4yTwWGtrVUjbJeIT/gceo2QidbWpA6te1kJacROhYKs28BK8iOS6YcO7nUMQ5SH3yHikm2am4ywbUnUSa0pylcSgDa3DnyuGFvrMLuNjzc5L6YDyg9AqOUIxH/Zt4hIg4Ko0oLUhiphCjred4uCpGK2XN+36BbVyybWHkpLhOvUdpLt9BB8BRhs6eM1myE19+hh2aBj8opCH6IR3Wxlo+6RVAgxFAhBR4Pa+e6xYjr3Elm5Olczq4t5IAJlhbyAZ17gkqyLlr08B5wh6gv+yetJBUUD73uFc0nZ8YWL/RhEPzx2HQ0Y+2FwF4PXDHb8WdTHxnDSj+ROL0s/IWRosBy36BlFZ2beOTGX+WpZOj8ZY3QUiLDScGUlPGLDMerSOn5l8eiytCx5y453gGNUSCJvDljpMHFYSmfsPgKZrLj1cgM0wWR4++zefTvliloQPW4sLt6MLc3mjhDGpq2MpPeLSZRrU7l/ZyDFgteAXvYAV/hI6InywkaRX6k10qBzSaC63TY8WswJRRyMSbKYMkbEwMYzHpItJQDY7RY9taMRIuLimbrH0xeCCOAo0wFnpjDoxvSykx5caYVmX263axY0iq9oYG9pMS6r3fepZjW45JG68+YNfR',
      eat2: 'data:audio/ogg;base64,T2dnUwACAAAAAAAAAAAJZ5mAAAAAAB3p2LcBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAAAlnmYABAAAAbD69GAE9T3B1c1RhZ3MMAAAATGF2ZjYxLjkuMTA3AQAAAB0AAABlbmNvZGVyPUxhdmM2MS4zMy4xMDIgbGlib3B1c09nZ1MABIw5AAAAAAAACWeZgAIAAADrZ6FNEEpWUlFUUVBPSkxGTElBQTR4g8oo7uIjoz71xrizEzQrPp+ASxzcLehB483yOwFYYX1X5V6ghHDMHA52xhLyhUMMb7GtyUoGjFTWOxcwyb2hUNuo36jNll8pfXiEee83Ki0xZgJw+GHykqkU+X9+uKJrgmW9xPgNqFr2Mk/lMmL5N8lkDRtXg+iFzeyCHa8LTIL+tvoz1HgRbwt//AwVWLJ6w3xT1yiL4cpdytVhl+5+eIWO2c8CKWNHTKhruE3J9JkgB1yHGAjK57hKL8WudgfOyaJpUoZy+d0GSE9Ji79Ge5jzrtk3zvJEux4UuUOff++QvFT9XWWSF0x4RzgrVA/myniW+QfDwEVBwQuDorWHAWT79JliIC8tR+W/4EZulDczmXt34/12e4HsZZEBZFZ72YcVqK/IBGJs9hXYcSk0VrsnBPRH8mQbbh4QSDoMF2qNxXiXa0Zj7D5NX75OdHOYlZx4MMqM46BJF1R5O276WxhSmUunc7SaLCefI5JHL/Iag/2x+bMA4whe9qtHMfHtopYAuuCWUPLLYNkDP0sDdO7kAjQ4JniXbQynSNYJrRhU3zUhI1N0MevB973SIPhiQv2YObe+gCIG8eow2uCuY1abfqO51mQRNuVelIgW95B/CZUR1vsweYKTAxBS8wfkUfZ5AaN3F3iFtHdjsNDn0g+y5dNi+6ZQJo8i5Sc9ItK6kGiml8+lFeLJo2fu8rhdwQXPlnMc8UizN6VQCcLEANE5TiN+SHu9F2x0szU4pW+Cr70L261XeIWbJtadx8exnFydnO2wZ7DmtSRXIi5ff7k2sBiQ4EAGQ6HXnkdReMVmIR8Hp3nWyiD4Lv8b5KpfaXugTp6EDqS3Iu7Ry5H5ydsMuk85bHiXOaAMAw0XSBbeqySXDb8YC46qlcjIIX6IOI9fZsHxdyJjuBDbhCTXWhq4y1p0L520J/dZfBZyKR5/scJKpmvJCk3LZOkRifiteJYLK5akSzwe8KdxlpEieDlQibp0kSxl9RbsRp47YI1JYsL35Af270SW9HE+5Ui3q6GoVgKE8cSgJ0c2qyP3uw6WAN/epbxzjnl5xniVrhCbyW6j9SPzIMzS7H/LUPn9mrhEcSXnqJPN3dHv/hy+e43EmZoZmLyeFqPaKt3tNpGcRDIOVXRqm75Jo7vvVOoTfBp4lUlOhb+ZzVD6sDfpeveE6YfLcnkI+kzoyEFd7rAKOGR1cnXTRCbrJPi3U7kYi1U5ITFIf6ve6nQ/BPVK/LP6LCfOuEPUOcQfHhpReJRmajYk1eooIGQ0raPhyu9Lk1XGWckFNQzDZLlMzROXRWF6bzRMN3VF9qBDaMbV46DiqARdR3ZozJ2wJS1Wq5aPryyixjyDong+qwb6rqt8TiiS201RkVuxMLKWEZ6SMP7e+GXzKl7RLwJhajfrB4rSKbwNDcCg32PzvipemQUd4MRpRWzFtRH6eAXAQ2auwDdCGk1/UOlAaM7gL38IygxaI2jqEobmW/B5NLnj+KK7fcHv9d2URa4D4e1mp3zeSX+d8ViBVtck7Jd4II4CjSpXyXxYGei359H6qBDugZACQUiGTigphp1jtfV7lUlMaPNPkM8qtRLBG35FYjDo',
      eat3: 'data:audio/ogg;base64,T2dnUwACAAAAAAAAAAD00p9zAAAAAEGLBgUBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAAPTSn3MBAAAAUg/nNQE9T3B1c1RhZ3MMAAAATGF2ZjYxLjkuMTA3AQAAAB0AAABlbmNvZGVyPUxhdmM2MS4zMy4xMDIgbGlib3B1c09nZ1MABHc1AAAAAAAA9NKfcwIAAAA1KuY1D0pOVExPSlBOVEdFOkNOMXiA061O+FF1dEFFZ2r0awRvBn8KffpyEiBTmxqp6NTf085/BuYUKQh8p6zvtkHB6gWB13cjK33rgAZXhMAoYNqIOki1iFdoZRwceJc0zK11j19RtZ30GknKOrLQG2K0HxwaedNaw5FvwvOAvQrf7zyPfSXwxspz3JnwVX2iquHYjdzomwmSuQMsifeD9IgzqIyJWCbbkQuAeJcTcEU5pV1+Pk/Bx724jKfORVL4BzlnKiuadnAxf/N+KWpFI+IA28kr8uociD3/zDGi3xXef+xcw+RW0iIkWrIvmM+crrTNuN0yZjanGUsxY6fneJc/mxHgq2CRIN1SNLe+CBqVfgUQ4sdSqRAktHi44Ei3aWd/+vN3scvW+YKdBY3Cx5rST/xHEKO5MUhB5sGesaQMLsZaOhZgX346/niFnOe6xYaPyTWgicny4+MO4J+Zabaxsei1jVi3X1n6fO4ujGC7sNlsZmncPp5sDO13QuLXR4W5UVB37cYEdUkEXbV2MUtx7w9eHDzSJ0R4hYCcJvj5Zr+XnRJOKcwCl+mNLWtTr3OgYtKRJwICzXWDZMx+igyUqaGA+AeDsFkDCi+MhX8mI9byWVXSmcMOBMngQHUpcJTGzXiFeeQHJENAsNKsC1TUDzemG2JxhHzRhw0AxS739wtWeqGnymQiXGMld+9nrXsh31LS7dtq9z1rKn0piMoDw+lvFPu86MT9wQ2DGsXUkaCveIUxKosSTJrNlZSuLHwGYH9r6hcTfS3lZOAnC+zEb5iHTh60MlP9DFo6EYmagv+5Bn6t9gWK1dpCDsgafNsSOSgzMLn/641mQNPi27VpeIRsrkbPG9/Yc2hUEy1kbKiXDYmig8HRWJsbe/JACUO1GokCBMi1kpUZJTltrkAK3utNchdaOxqxQxtQGybYZkwsRJ1ttn1KSifXnZEpigMCgrb1eJLv1wCaH4bmsjnGqnuSieca2jQf3lo354OuO4B27db/Qywv0M79OtM8/4LAKqud2JjkOf/zW1rTKr6vnNXYelI5+C9nIOV4Bkgn7Z0pOuT0xqXwq23DKm9piazsmxD+z+ZGONudpqTtBuFoY4Y+Bv3Ply7r8fhclgMD/QUTTHzgGMKA3MZ5Xhciog14Pa5Q/9xe2BjIwSZcJ3i21fqf2RixSboPdV4B3U1PvANgBMfgFQ56Dn+EB0HroM+aA6poR1WfstAleAYJTuueP5H+wtvkJ+hWgPwWETDen7THHzjGX9Hon61uKfz5r1KySIL+qe5dFxAbLYq0xUmWBV2q/qK1eo33FufRMHiChEshj5wDPm1/VL6IXEffz7NIIUvV5J9HlMvgZ6urHQEe22SQwPBONt86N6CRo8haal2YG3kJtl6h8TB+mDKfAOx+vPurNlqhsqxinXgFqLAP2+1cBwIdMV80GjM9IRJvyXJC0CttvBpGpwAAAAAAAAAGX+etgN6XkUJ66VI=',
      burp: 'data:audio/ogg;base64,T2dnUwACAAAAAAAAAABP0RNKAAAAAMGjY2kBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAAE/RE0oBAAAA7hRLYgE9T3B1c1RhZ3MMAAAATGF2ZjYxLjkuMTA3AQAAAB0AAABlbmNvZGVyPUxhdmM2MS4zMy4xMDIgbGlib3B1c09nZ1MABKw+AAAAAAAAT9ETSgIAAAAqzR3gETpYUlZIWUpMVFZPSUlCRkE0eACtC58YOihMTt+mU22IluWcrxHJq31taGaAqNuDCBJuByDfnEfQtFArBZOzDuvuvuNRINNThKOelXiC4nxzlDASHLwZAL83tjv02mnfeY5i4xsM7Pj48Td1TXQtFLCde/PyqVcW2l953yxXV0tl3Eh/fDTXoG3BvtoWap2T6yxma+NEgXbu25zAdKY+JTQp+FF4kxKIftea9GNR39Ydnqhx2u1IdAmAnwjJ5KXT+49AEQhWmCPwHJzf+e97hleMqHbksmf4ipjD10Qf8L1pQbQAAskhIP6kWEJ8EGzYwUT9QrzkeIQoYOyfNV8BJyhSrApbddDdxJCWCtWAhJXXvD+0oS1wcP1stca33KEUYDX7YGjsQ3SjQSvB6ImiNCEcpR29DOxUUMPZQpZ9dckXkBqRE71GPdLGk+Z4hFwVBQGliaY0cVc56y+TwCI6d+mj5K720rF1uRe9PmsDPIlFtfeqpuAXgYS0dBQMiH2Hx0lx7Ft6g6Ykn2vHz0Z25A5Tl6B4gxEvmUEZOskfDN7E02JNxaAxra8rtq0jg0BbtBoRgbRemKM6Sj2l6vk1v+Js99K4Gcj7jTdrIoOUWOClDwvJnlfbn/zQv9G4rYhC6oWAChJFlWSnSA+Ho3iEXFgoUTMwJmrJJMG8QFoe8Hu4ZMUdSmRrekbxaELvaJ3AapwM2i9lpvrEUCJJybiJ4kiFhune7gIgoEqrWaU1oX5lCgC9a1LseIN1lCCMdBuZqDwUk67IGgkq85smJVjZv7BJfwKx0cal3J//rnxAHQbJ1dmjvfzbINuEY11Q4viTWWxBA7DAISDzlEWy+dzwvv4eIXiFWg212vRZGaPX8DU4SMSvPylpH2aBQmc4VOXjsGge0WbAQf4wiFMuaCuGCcaCP5rVLGbbOQssbbREm6Hr6Fh33ZHr6l1Jyn3HsypB/oaroD3n+HiQxXo7svQHKPmMrPiDW+sjbHDiPKYEhK/wucDaG8ojwM2DkcrWfcB/jtlPqGngVH72MdvbZVwH4qs2dt2UI8YMOEWoqwT80FcIsYG0aPVEjjaL8bpaeI6AAgaQxab0upO4G3w9yny0PrB/NUPJBoeVIEor3yNCU6xuIF9oV3rGS+2njpwRziRUhO48f8ZIuVxBp6GwRPQhd++GH5XoLH0t9/MOW3iNffqc2amJ23p3Zl4LxjD0z8+02DOkuYWMjGdegSEDgq5gW7ZULe+odYTz+zxFDqFWay7jI+x9s8fEubonGA8XkwJmpCyT18N4BcZTIQUNEXN5uFHdd/orbdWCTNw7APkAdj+G+UpMmQh38pww5qVC4vkIX8oOsMc9syGvXQcYlJU1PppfvV+QVquTPm4Nt4bUeDb4N0gZYKbRCDB/xTUozMC6nX+5bunEMcAm8b8Cv30TtIRWmiiwRcNCMFiTeFWnje//+Z5oIoyh8Mjnq/LAfh79eCypURw0V0lDdyr94mqY5iJGubeNeMZmw98iyTRDoG8TWJdjInXbjJMW+BwNvXbHqIeqoY8tOEvOSdCLok7gZOHOf+60TXggsiXkNW7ZOJIU4uQ5upQP95ETMaCF4uMN4iN2/EIJ/zz2XnqGKf00sun4osFedEI1egrHZfYIC7pSejcJVmcNeAv6SwRFChNbq558YqbvKSAxsMsE+GKqk2tQCP6NaNQxVLxWRYfPm5uuPXEX5fCvCjXktg==',
      levelup: 'data:audio/ogg;base64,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',
    };
    /* AUDIO-ASSETS END */

    /* 七段几何直接沿用本体的 44×72 单格；面板里缩到 16×26。 */
    const SEG_POINTS = {
      a: '8,4 10,2 34,2 36,4 34,6 10,6',
      b: '38,8 40,10 40,30 38,32 36,30 36,10',
      c: '38,40 40,42 40,62 38,64 36,62 36,42',
      d: '8,68 10,66 34,66 36,68 34,70 10,70',
      e: '6,40 8,42 8,62 6,64 4,62 4,42',
      f: '6,8 8,10 8,30 6,32 4,30 4,10',
      g: '8,36 10,34 34,34 36,36 34,38 10,38',
    };
    const SEG_DIGITS = {
      '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
      '5': 'afgcd', '6': 'afgecd', '7': 'abc', '8': 'abcdefg', '9': 'abcfgd',
    };
    const WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

    const accentHex = () => {
      try {
        const value = window.getComputedStyle(document.documentElement).getPropertyValue('--dsh-accent').trim();
        return /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#00FFF0';
      } catch (error) {
        return '#00FFF0';
      }
    };
    const hexRgb = (hex) => {
      const raw = hex.replace('#', '');
      return [parseInt(raw.slice(0, 2), 16), parseInt(raw.slice(2, 4), 16), parseInt(raw.slice(4, 6), 16)];
    };
    const spriteState = { accent: null, url: null };
    /* 七段数字用 canvas 烤成一张 3 倍图再缩下来；面板打开时直接复用，不再现场画。 */
    const sevenSprite = () => {
      const accent = accentHex();
      if (spriteState.url !== null && spriteState.accent === accent) return spriteState.url;
      spriteState.accent = accent;
      spriteState.url = null;
      try {
        const cellW = 44;
        const cellH = 72;
        const scale = 3;
        const canvas = document.createElement('canvas');
        canvas.width = cellW * 10 * scale;
        canvas.height = cellH * scale;
        const context = canvas.getContext('2d');
        if (!context) return null;
        const rgb = hexRgb(accent).join(',');
        const trace = (points) => {
          context.beginPath();
          points.split(' ').forEach((pair, index) => {
            const [x, y] = pair.split(',').map(Number);
            if (index === 0) context.moveTo(x * scale, y * scale);
            else context.lineTo(x * scale, y * scale);
          });
          context.closePath();
        };
        for (let digit = 0; digit < 10; digit += 1) {
          const lit = SEG_DIGITS[String(digit)] || '';
          context.save();
          context.translate(digit * cellW * scale, 0);
          context.fillStyle = 'rgba(' + rgb + ',0.18)';
          for (const name of Object.keys(SEG_POINTS)) {
            if (lit.indexOf(name) >= 0) continue;
            trace(SEG_POINTS[name]);
            context.fill();
          }
          context.shadowColor = 'rgba(' + rgb + ',0.9)';
          context.shadowBlur = 3.5 * scale;
          context.fillStyle = accent;
          for (const name of Object.keys(SEG_POINTS)) {
            if (lit.indexOf(name) < 0) continue;
            trace(SEG_POINTS[name]);
            context.fill();
          }
          context.restore();
        }
        spriteState.url = canvas.toDataURL('image/png');
        /* 先把图解码进缓存，面板第一次打开时不用再为主图解码停一帧 */
        try {
          const image = new Image();
          image.src = spriteState.url;
          if (typeof image.decode === 'function') image.decode().catch(() => {});
        } catch (error) {
          /* ignore */
        }
      } catch (error) {
        spriteState.url = null;
      }
      return spriteState.url;
    };

    const pad2 = (value) => String(value).padStart(2, '0');
    const dayKeyOf = (ms) => {
      const date = new Date(ms);
      return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
    };
    const round4 = (value) => Math.round(value * 10000) / 10000;

    const readStore = (key, fallback) => {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return fallback;
        const value = JSON.parse(raw);
        return value && typeof value === 'object' ? value : fallback;
      } catch (error) {
        return fallback;
      }
    };
    const writeStore = (key, value) => {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch (error) {
        /* 配额满时保持内存视图，不打断读数 */
      }
    };

    /* 音量读数一律夹紧：总音量允许到 200%（100% 以上是额外增益），各部分只到 100%。 */
    const clampVolume = (value, max = 100) => {
      const number = Number(value);
      if (!Number.isFinite(number)) return Math.min(100, max);
      return Math.max(0, Math.min(max, Math.round(number)));
    };
    const readAudioConfig = () => {
      const stored = readStore(AUDIO_KEY, null);
      const merged = Object.assign({}, AUDIO_DEFAULTS, stored && typeof stored === 'object' ? stored : {});
      /* v1 → v2：旧的单字段 volume 当成总音量；各部分默认 100%（响度和改之前一致）。 */
      const legacy = stored && typeof stored === 'object' && stored.volume !== undefined
        ? clampVolume(stored.volume, AUDIO_NUMERIC_MAX.master)
        : null;
      return {
        deductSound: merged.deductSound !== false,
        burpSound: merged.burpSound !== false,
        rechargeSound: merged.rechargeSound !== false,
        master: legacy === null ? clampVolume(merged.master, AUDIO_NUMERIC_MAX.master) : legacy,
        parts: {
          deduct: clampVolume(merged.deductVolume),
          burp: clampVolume(merged.burpVolume),
          levelup: clampVolume(merged.levelupVolume),
        },
      };
    };
    /* 写回永远是完整的 v2 扁平形状（迁移过来的字段也一起落下来），旧 volume 字段顺手清掉。 */
    const writeAudioConfig = (patch) => {
      const current = readAudioConfig();
      const next = {
        v: 2,
        deductSound: current.deductSound,
        burpSound: current.burpSound,
        rechargeSound: current.rechargeSound,
        master: current.master,
        deductVolume: current.parts.deduct,
        burpVolume: current.parts.burp,
        levelupVolume: current.parts.levelup,
      };
      for (const key of AUDIO_BOOL_KEYS) {
        if (patch && typeof patch[key] === 'boolean') next[key] = patch[key];
      }
      for (const key of AUDIO_NUMERIC_KEYS) {
        if (patch && patch[key] !== undefined) next[key] = clampVolume(patch[key], AUDIO_NUMERIC_MAX[key] || 100);
      }
      writeStore(AUDIO_KEY, next);
      return next;
    };

    /* 播放器设置（2026-12-08，vv 定的「播放器」设置根；2026-12-09 第41棒升到 v3）：
       - 2026-12-09：模式不再挂在「组件编辑」里，改成组件标题栏右上角一颗 链接 / 本地 开关；
         极简模式删掉（关掉歌词就是极简），新增播放顺序（列表循环 / 单曲循环 / 随机，vv 删掉了顺播）。
       - 存 dsh-exv-fn.player.v1，机器本地、不进预设（和声音设置同一条规矩）；
       - 写完派发事件，正在显示的播放器组件立刻跟着变。 */
    const PLAYER_KEY = 'dsh-exv-fn.player.v1';
    const PLAYER_EVENT = 'dsh-exv-fn-player-changed';
    const PLAYER_LAYOUTS = [
      { id: 'default', label: '默认' },
    ];
    const PLAYER_ORDERS = [
      { id: 'loop', label: '列表循环' },
      { id: 'one', label: '单曲循环' },
      { id: 'shuffle', label: '随机' },
    ];
    /* 2026-12-08 晚：红心整条线撤掉（vv 发现取消收藏检测不出来），歌词开关从设置页挪到组件上的 LRC 按钮。 */
    const PLAYER_DEFAULTS = { v: 3, source: 'link', lyrics: true, layout: 0, order: 'loop', volume: 1 };
    /* 本地音量（vv 2026-12-09 收尾项）：0~1，存在播放器配置里、机器本地，不进预设。 */
    const clampPlayerVolume = (value) => {
      const number = Number(value);
      if (!Number.isFinite(number)) return 1;
      return Math.max(0, Math.min(1, number));
    };
    const clampLayout = (value) => {
      const index = Math.round(Number(value));
      if (!Number.isFinite(index)) return 0;
      return Math.max(0, Math.min(PLAYER_LAYOUTS.length - 1, index));
    };
    const playerLayoutOf = (value) => PLAYER_LAYOUTS[clampLayout(value)] || PLAYER_LAYOUTS[0];
    const playerOrderOf = (value) => PLAYER_ORDERS.find((item) => item.id === value) || PLAYER_ORDERS[0];
    const readPlayerConfig = () => {
      const stored = readStore(PLAYER_KEY, null);
      const merged = Object.assign({}, PLAYER_DEFAULTS, stored && typeof stored === 'object' ? stored : {});
      return {
        v: 3,
        source: merged.source === 'local' ? 'local' : 'link',
        lyrics: merged.lyrics !== false,
        layout: clampLayout(merged.layout),
        order: playerOrderOf(merged.order).id,
        volume: clampPlayerVolume(merged.volume),
      };
    };
    const writePlayerConfig = (patch) => {
      const current = readPlayerConfig();
      const next = {
        v: 3,
        source: current.source,
        lyrics: current.lyrics,
        layout: current.layout,
        order: current.order,
        volume: current.volume,
      };
      if (patch && typeof patch === 'object') {
        if (patch.source === 'local' || patch.source === 'link') next.source = patch.source;
        if (typeof patch.lyrics === 'boolean') next.lyrics = patch.lyrics;
        if (patch.layout !== undefined) next.layout = clampLayout(patch.layout);
        if (patch.order !== undefined) next.order = playerOrderOf(patch.order).id;
        if (patch.volume !== undefined) next.volume = clampPlayerVolume(patch.volume);
      }
      writeStore(PLAYER_KEY, next);
      try { window.dispatchEvent(new CustomEvent(PLAYER_EVENT)); } catch (error) { /* ignore */ }
      return next;
    };

    /* 全局字体替换（2026-12-08，vv 定的第三项，第40棒）：
       - **自包含**：非系统字体（Borda / 方正大标宋 / 方正宋三）随包带在 ./fonts，由宿主的只读路由
         `/dsh-exv-fn/font/<name>` 发出来；其余预设都是 Windows 自带字体，直接按 family 引用。
         每个预设都声明了 `@font-face { src: local(...), url(...) }`：本机装了就先用本地字形，没装才下载包内文件。
       - 中英分开换：英文字体管拉丁字形，中文字体管 CJK；顺序是「英文 → 宿主拉丁段 → 中文 → 宿主中文段」，
         所以只换中文时英文仍是宿主原来的 Segoe UI；
       - 应用方式：覆盖宿主的 --dsw-font-family 并在 body 上钉一遍，代码块 / KaTeX / 特殊字标用的是别的规则；
       - 存 dsh-exv-fn.font.v1，机器本地、不进预设；改完点「应用 / 保存」立即生效，不用重启。 */
    const FONT_KEY = 'dsh-exv-fn.font.v1';
    const FONT_STYLE_ID = 'dsh-exv-fn-font';
    const FONT_FACE_PREFIX = 'EXV Font ';
    const FONT_FILE_ROUTE = '/dsh-exv-fn/font/';
    const FONT_CJK_TEST = /PingFang|Hiragino|Microsoft YaHei|Noto Sans|SimSun|Songti|Hei|雅黑|宋|黑|等线|方正/i;
    const FONT_HOST_FALLBACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Helvetica, Arial, sans-serif';
    /* 预设字体表：file 有值 = 随包内嵌（./fonts），没有 = 系统字体按 family 引用。
       三个分支：
       - 常用（不分中英）：一个字体统一整个界面，全是 Windows 自带字体；
       - 科幻 · 英文 / 科幻 · 中文：分开换，内嵌 Borda / 方正三支，细等线两边都有。 */
    const FONT_COMMON_PRESETS = [
      { id: 'default', label: '默认', family: '' },
      { id: 'arial', label: 'Arial', family: 'Arial' },
      { id: 'calibri', label: 'Calibri', family: 'Calibri' },
      { id: 'times', label: 'Times New Roman', family: 'Times New Roman' },
      { id: 'songti', label: '宋体', family: 'SimSun' },
      { id: 'kaiti', label: '楷体', family: 'KaiTi' },
      { id: 'fangsong', label: '仿宋', family: 'FangSong' },
    ];
    /* 科幻两排**不放「默认」档**（vv 2026-12-08：默认放到常用分支里，科幻只放真字体，免得弄混）。
       顺序把中性字体放前面：切到科幻时先套第一支（Bahnschrift / 黑体），再按需换。 */
    const FONT_LATIN_PRESETS = [
      { id: 'bahnschrift', label: 'Bahnschrift', family: 'Bahnschrift' },
      { id: 'bahnschrift-light', label: 'Bahnschrift Light', family: 'Bahnschrift Light' },
      { id: 'borda', label: 'Borda', family: 'Borda-Medium', file: 'borda-medium.otf' },
      { id: 'xidengxian', label: '方正细等线', family: '方正细等线_GBK', file: 'fzxidengxian-gbk.ttf' },
    ];
    const FONT_CJK_PRESETS = [
      { id: 'hei', label: '黑体', family: 'SimHei' },
      { id: 'songsan', label: '方正宋三', family: '方正宋三_GBK', file: 'fz-songsan-gbk.ttf' },
      { id: 'dabiaosong', label: '方正大标宋', family: '方正大标宋_GBK', file: 'fz-dabiaosong-gbk.ttf' },
      { id: 'xidengxian', label: '方正细等线', family: '方正细等线_GBK', file: 'fzxidengxian-gbk.ttf' },
    ];
    const FONT_PREVIEW_TEXT = 'EXTERVENTION 过干预主题包 3.0.0 Final Stable';
    /* 宿主中文默认字体的显示名（family 名是英文的换中文显示） */
    const FONT_CJK_DISPLAY = {
      'Microsoft YaHei': '微软雅黑',
      'Microsoft YaHei UI': '微软雅黑',
      'PingFang SC': '苹方',
      'Hiragino Sans GB': '冬青黑体',
      'Noto Sans SC': 'Noto Sans SC',
      SimSun: '宋体',
    };
    const fontFileFormat = (file) => (/\.otf$/i.test(file) ? 'opentype' : 'truetype');
    /* 三张表合并去重后生成 @font-face（细等线在英文 / 中文两边都有，按 id 去重） */
    const FONT_FACE_RULES = (() => {
      const seen = new Set();
      const rules = [];
      FONT_COMMON_PRESETS.concat(FONT_LATIN_PRESETS, FONT_CJK_PRESETS).forEach((preset) => {
        if (!preset.family || seen.has(preset.id)) return;
        seen.add(preset.id);
        /* 先 local()（本机装了就直接用，零下载），再 url()（随包内嵌的自包含兜底） */
        const sources = ['local("' + preset.family + '")'];
        if (preset.file) {
          sources.push('url("' + FONT_FILE_ROUTE + preset.file + '") format("' + fontFileFormat(preset.file) + '")');
        }
        rules.push('@font-face { font-family: "' + FONT_FACE_PREFIX + preset.id + '"; src: ' + sources.join(', ') + '; font-display: swap; }');
      });
      return rules;
    })();

    /* 字体是否真的画得出来：canvas 渲染同一段字，和不存在的 family 的位图对比（纯同步，不加载任何文件）。 */
    const fontProbe = (() => {
      let ctx = null;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 96;
        ctx = canvas.getContext('2d');
      } catch (error) { ctx = null; }
      const hashOf = (fontSpec, text) => {
        if (!ctx) return '';
        try {
          ctx.clearRect(0, 0, 640, 96);
          ctx.font = fontSpec;
          ctx.fillStyle = '#000';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(text, 6, 70);
          const data = ctx.getImageData(0, 0, 640, 96).data;
          let hash = 2166136261;
          for (let i = 0; i < data.length; i += 4) {
            hash ^= (data[i] + data[i + 1] * 3 + data[i + 2] * 7 + data[i + 3] * 11);
            hash = Math.imul(hash, 16777619) >>> 0;
          }
          return String(hash);
        } catch (error) { return ''; }
      };
      const missingLatin = hashOf('48px "__dsh_exv_missing_family__"', 'EXV Theme 0123456789');
      const missingCjk = hashOf('48px "__dsh_exv_missing_family__"', '字体预览：方正宋三与等线');
      return {
        renders: (family) => {
          if (!family) return false;
          if (hashOf('48px "' + family + '"', 'EXV Theme 0123456789') !== missingLatin) return true;
          return hashOf('48px "' + family + '"', '字体预览：方正宋三与等线') !== missingCjk;
        },
      };
    })();

    /* 预设最终用哪个 CSS family：
       1) 内嵌字体 → 用包里的 @font-face（family 名是包装名）；
       2) 系统字体直接认得（Bahnschrift / Bahnschrift Light / SimHei / DengXian / Times）→ 用系统 family；
       3) 系统认不到、又没有内嵌 → 用 local() 包装兜底。
       第 2 条是 Bahnschrift Light 的修复点：包装 family 的 local("Bahnschrift Light") 会退到常规字重，
       直接引用系统 family 才能拿到 Light 字形（本棒实测）。 */
    const fontCssFamily = (preset) => {
      if (!preset || !preset.family) return '';
      if (preset.file) return FONT_FACE_PREFIX + preset.id;
      if (fontProbe.renders(preset.family)) return preset.family;
      return FONT_FACE_PREFIX + preset.id;
    };
    const fontPresetById = (list, id) => list.find((item) => item.id === id) || list[0];

    /* 宿主原始字体栈：从 --dsw-font-family 读一次，按「第一个中文字体」切成拉丁段 / 中文段。
       必须在注入覆盖之前读（所以缓存；注入之后这个变量就变成我们自己的栈了）。 */
    const fontHostParts = (() => {
      let cached = null;
      const split = (raw) => {
        const parts = String(raw || '').split(',').map((item) => item.trim()).filter(Boolean);
        const index = parts.findIndex((item) => FONT_CJK_TEST.test(item));
        if (index < 0) return { latin: parts, cjk: [] };
        return { latin: parts.slice(0, index), cjk: parts.slice(index) };
      };
      return () => {
        if (cached) return cached;
        let raw = '';
        try { raw = getComputedStyle(document.documentElement).getPropertyValue('--dsw-font-family'); } catch (error) { raw = ''; }
        cached = split(raw || FONT_HOST_FALLBACK);
        if (!cached.latin.length && !cached.cjk.length) cached = split(FONT_HOST_FALLBACK);
        return cached;
      };
    })();

    /* 「默认」的真实名字：从宿主栈里挑第一个真的画得出来的（拉丁段 / 中文段各一个）。 */
    const fontDefaultNames = (() => {
      let cached = null;
      return () => {
        if (cached) return cached;
        const host = fontHostParts();
        const pick = (parts, display) => {
          for (const raw of parts) {
            const family = String(raw).replace(/^["']|["']$/g, '').trim();
            if (!family || /^-apple-system$|^BlinkMacSystemFont$|^sans-serif$|^system-ui$|^Helvetica Neue$|^Helvetica$|^Arial$/i.test(family)) continue;
            if (fontProbe.renders(family)) return display ? (display[family] || family) : family;
          }
          return '';
        };
        cached = {
          latin: pick(host.latin, null) || '系统默认',
          cjk: pick(host.cjk, FONT_CJK_DISPLAY) || '系统默认',
        };
        return cached;
      };
    })();

    const readFontConfig = () => {
      const stored = readStore(FONT_KEY, null);
      const source = stored && typeof stored === 'object' ? stored : {};
      const latinId = (id) => {
        if (id === 'dengxian') return 'xidengxian';
        return FONT_LATIN_PRESETS.some((item) => item.id === id) ? id : '';
      };
      const cjkId = (id) => {
        if (id === 'dengxian') return 'xidengxian';
        return FONT_CJK_PRESETS.some((item) => item.id === id) ? id : '';
      };
      const commonId = (id) => (FONT_COMMON_PRESETS.some((item) => item.id === id) ? id : 'default');
      const savedMode = source.mode === 'scifi' || source.mode === 'common' ? source.mode : '';
      if (!savedMode) {
        /* v1（只有 latin / cjk）→ v2 迁移：当时 times 在科幻英文里、dengxian 在中文里 */
        if (source.latin === 'times') {
          return { v: 2, mode: 'common', common: 'times', latin: FONT_LATIN_PRESETS[0].id, cjk: FONT_CJK_PRESETS[0].id };
        }
        const latinMigrated = latinId(source.latin);
        const cjkMigrated = cjkId(source.cjk);
        if (latinMigrated || cjkMigrated) {
          return {
            v: 2,
            mode: 'scifi',
            common: 'default',
            latin: latinMigrated || FONT_LATIN_PRESETS[0].id,
            cjk: cjkMigrated || FONT_CJK_PRESETS[0].id,
          };
        }
        return { v: 2, mode: 'common', common: 'default', latin: FONT_LATIN_PRESETS[0].id, cjk: FONT_CJK_PRESETS[0].id };
      }
      return {
        v: 2,
        mode: savedMode,
        common: commonId(source.common),
        latin: latinId(source.latin) || FONT_LATIN_PRESETS[0].id,
        cjk: cjkId(source.cjk) || FONT_CJK_PRESETS[0].id,
      };
    };
    const fontStackOf = (config) => {
      const draft = config || readFontConfig();
      const host = fontHostParts();
      const families = [];
      if (draft.mode === 'common') {
        /* 常用：一个字体放在最前面，中英都由它（它没有的字形按宿主栈回落） */
        const commonFamily = fontCssFamily(fontPresetById(FONT_COMMON_PRESETS, draft.common));
        if (commonFamily) families.push('"' + commonFamily + '"');
        host.latin.forEach((family) => families.push(family));
        host.cjk.forEach((family) => families.push(family));
      } else {
        const latinFamily = fontCssFamily(fontPresetById(FONT_LATIN_PRESETS, draft.latin));
        if (latinFamily) families.push('"' + latinFamily + '"');
        host.latin.forEach((family) => families.push(family));
        const cjkFamily = fontCssFamily(fontPresetById(FONT_CJK_PRESETS, draft.cjk));
        if (cjkFamily) families.push('"' + cjkFamily + '"');
        host.cjk.forEach((family) => families.push(family));
      }
      families.push('sans-serif');
      return families.join(', ');
    };
    /* 常用分支选「默认」时把覆盖整个撤掉，界面回到宿主原样；科幻分支永远有真字体。 */
    function applyFontStyle() {
      const config = readFontConfig();
      const untouched = config.mode === 'common' && config.common === 'default';
      let style = document.getElementById(FONT_STYLE_ID);
      if (untouched) {
        if (style && style.parentNode) style.parentNode.removeChild(style);
        return;
      }
      if (!style) {
        style = document.createElement('style');
        style.id = FONT_STYLE_ID;
        style.setAttribute('data-dsh-fn', 'font');
        document.head.appendChild(style);
      }
      const stack = fontStackOf(config);
      /* 两件事一起做：① 覆盖宿主字体变量（body 的 font-family 读的就是它，另外编辑器之类也直接引用它）；
         ② 同时在 body 上直接钉一遍 font-family —— 宿主在 body 上自己声明了这个变量（不是从 html 继承的），
         只改 :root 到不了 body（本棒实测）。代码块 / 公式的 font-family 是显式声明的，不会被这两条影响。 */
      style.textContent = ':root, html, body { --dsw-font-family: ' + stack + ' !important; }\n'
        + 'html, body { font-family: ' + stack + ' !important; }';
    }
    const writeFontConfig = (patch) => {
      const current = readFontConfig();
      const next = { v: 2, mode: current.mode, common: current.common, latin: current.latin, cjk: current.cjk };
      if (patch && (patch.mode === 'common' || patch.mode === 'scifi')) next.mode = patch.mode;
      if (patch && FONT_COMMON_PRESETS.some((item) => item.id === patch.common)) next.common = patch.common;
      if (patch && FONT_LATIN_PRESETS.some((item) => item.id === patch.latin)) next.latin = patch.latin;
      if (patch && FONT_CJK_PRESETS.some((item) => item.id === patch.cjk)) next.cjk = patch.cjk;
      writeStore(FONT_KEY, next);
      applyFontStyle();
      return next;
    };
    /* 设置页的分段档位（常用那一排的「默认」显示成宿主真实字体名，vv 要求别只写「默认」） */
    const fontOptionsOf = (presets, defaultName) => presets.map((preset) => ({
      id: preset.id,
      label: preset.id === 'default' ? (defaultName || '默认') : preset.label,
    }));
    /* 把设置页草稿值归一成字体配置（分支 / 常用 / 科幻英中）；科幻两排没有「默认」，缺省就取第一支 */
    const fontConfigOfDraft = (values) => {
      const draft = values && typeof values === 'object' ? values : {};
      return {
        mode: draft.fontMode === 'scifi' ? 'scifi' : 'common',
        common: FONT_COMMON_PRESETS.some((item) => item.id === draft.fontCommon) ? draft.fontCommon : 'default',
        latin: FONT_LATIN_PRESETS.some((item) => item.id === draft.fontLatin) ? draft.fontLatin : FONT_LATIN_PRESETS[0].id,
        cjk: FONT_CJK_PRESETS.some((item) => item.id === draft.fontCjk) ? draft.fontCjk : FONT_CJK_PRESETS[0].id,
      };
    };
    /* 字体预览（设置页里的一整块自定义行）：只留中英混排一行，文案用主题包自己的名字 */
    const fontPreviewNode = (values) => {
      const cfg = fontConfigOfDraft(values);
      const stack = fontStackOf(cfg);
      const names = fontDefaultNames();
      let meta;
      if (cfg.mode === 'common') {
        const common = fontPresetById(FONT_COMMON_PRESETS, cfg.common);
        const label = cfg.common === 'default' ? ('界面默认（' + names.latin + ' / ' + names.cjk + '）') : common.label;
        meta = '中英混排 · 常用：' + label;
      } else {
        const latin = fontPresetById(FONT_LATIN_PRESETS, cfg.latin);
        const cjk = fontPresetById(FONT_CJK_PRESETS, cfg.cjk);
        meta = '中英混排 · 科幻：英文 ' + latin.label + ' / 中文 ' + cjk.label;
      }
      return h('div', { className: 'dsh-fn-font-preview' },
        h('div', { className: 'dsh-fn-font-preview-cap' }, '字体预览'),
        h('div', { className: 'dsh-fn-font-preview-block' },
          h('div', { className: 'dsh-fn-font-preview-meta' }, meta),
          h('div', { className: 'dsh-fn-font-preview-sample', 'data-mixed': '', style: { fontFamily: stack } }, FONT_PREVIEW_TEXT)));
    };

    /* 声音引擎：一条 master 线路 + 优先级调度。
       - 同级 / 下级排队；上级可以插进来，并且允许和正在播的同时响；
       - 首次 pointerdown / keydown 才创建并 resume AudioContext（浏览器自动播放限制）；
       - 资源是 base64 内嵌的 32k Opus（MC 的 eat1-3 / burp / levelup），打开包就能用，不需要额外文件；
       - 所有 cue 的音量再乘一次设置里的 0~100% 总音量。 */
    const audioEngine = (() => {
      const MAX_ACTIVE = 4;
      const MAX_QUEUE = 4;
      const CUES = {
        deduct: { priority: 10, gain: 1, rate: [0.9, 1.1], pool: ['eat1', 'eat2', 'eat3'], gate: 'deductSound' },
        burp: { priority: 12, gain: 0.9, rate: [0.9, 1.0], pool: ['burp'], gate: 'burpSound' },
        /* 充值到账：MC 的升级音（experience level up 的「叮」）。
           优先级最高，充值到账时即使正在吃也会立刻响，不和扣款挤一个队列。 */
        levelup: { priority: 14, gain: 1, rate: [1, 1], pool: ['levelup'], gate: 'rechargeSound' },
      };
      let context = null;
      let master = null;
      let unlocked = false;
      let active = [];
      let queue = [];
      const buffers = new Map();
      const loading = new Map();
      const played = {};
      let lastGain = 0;
      let lastEat = '';

      const ensure = () => {
        if (context) return context;
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          context = new AC();
          master = context.createGain();
          master.gain.value = 0.85;
          const limiter = context.createDynamicsCompressor();
          limiter.threshold.value = -3;
          limiter.knee.value = 3;
          limiter.ratio.value = 6;
          limiter.attack.value = 0.003;
          limiter.release.value = 0.15;
          master.connect(limiter);
          limiter.connect(context.destination);
          return context;
        } catch (error) {
          return null;
        }
      };

      const decode = (id) => {
        if (buffers.has(id)) return Promise.resolve(buffers.get(id));
        if (loading.has(id)) return loading.get(id);
        const ctx = ensure();
        if (!ctx || !AUDIO_ASSETS[id]) return Promise.resolve(null);
        const promise = fetch(AUDIO_ASSETS[id])
          .then((response) => response.arrayBuffer())
          .then((buffer) => ctx.decodeAudioData(buffer))
          .then((decoded) => { buffers.set(id, decoded); return decoded; })
          .catch(() => null)
          .finally(() => { loading.delete(id); });
        loading.set(id, promise);
        return promise;
      };

      const preload = () => {
        if (!context) return Promise.resolve();
        return Promise.all(Object.keys(AUDIO_ASSETS).map((id) => decode(id).catch(() => null)));
      };

      const maxActive = () => (active.length ? Math.max(...active.map((item) => item.priority)) : 0);

      const drain = () => {
        while (active.length < MAX_ACTIVE && queue.length) {
          queue.sort((left, right) => right.cue.priority - left.cue.priority);
          const next = queue[0];
          if (active.length && next.cue.priority <= maxActive()) return;
          queue.shift();
          if (!start(next)) {
            next.tries = (next.tries || 0) + 1;
            if (next.tries > 3) continue;
            queue.unshift(next);
            window.setTimeout(drain, 200);
            return;
          }
        }
      };

      const start = (entry) => {
        const cue = entry.cue;
        if (!context) return false;
        let id = cue.pool[Math.floor(Math.random() * cue.pool.length)];
        if (cue.pool.length > 1 && id === lastEat) {
          id = cue.pool[(cue.pool.indexOf(id) + 1) % cue.pool.length];
        }
        if (cue === CUES.deduct) lastEat = id;
        const buffer = buffers.get(id);
        if (!buffer) {
          void decode(id);
          return false;
        }
        const rate = cue.rate[0] + Math.random() * (cue.rate[1] - cue.rate[0]);
        let source;
        try {
          source = context.createBufferSource();
          source.buffer = buffer;
          source.playbackRate.value = rate;
        } catch (error) {
          return false;
        }
        const config = readAudioConfig();
        const part = Number.isFinite(config.parts[entry.id]) ? config.parts[entry.id] : 100;
        const gain = context.createGain();
        gain.gain.value = cue.gain * (config.master / 100) * (part / 100);
        lastGain = gain.gain.value;
        source.connect(gain);
        gain.connect(master);
        const record = { priority: cue.priority, source };
        source.onended = () => {
          active = active.filter((item) => item !== record);
          drain();
        };
        active.push(record);
        try {
          source.start();
          played[entry.id] = (played[entry.id] || 0) + 1;
          return true;
        } catch (error) {
          active = active.filter((item) => item !== record);
          return false;
        }
      };

      const unlock = () => {
        const ctx = ensure();
        if (!ctx) return;
        unlocked = true;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        void preload();
        drain();
      };

      const request = (id, force) => {
        const cue = CUES[id];
        if (!cue) return false;
        if (!force && !readAudioConfig()[cue.gate]) return false;
        const ctx = ensure();
        if (!ctx) return false;
        if (!unlocked || ctx.state !== 'running') {
          unlock();
          return false;
        }
        const entry = { cue, id };
        if (!active.length) {
          if (queue.length) {
            if (queue.length >= MAX_QUEUE) queue.shift();
            queue.push(entry);
            drain();
          } else {
            start(entry);
          }
          return true;
        }
        if (cue.priority > maxActive()) {
          start(entry);
          return true;
        }
        if (queue.length >= MAX_QUEUE) queue.shift();
        queue.push(entry);
        return true;
      };

      /* 扣款音效（vv 2026-12-07 定的规则，见小本本「功能增强包」栏）：
         - 保底 1 声「吃」；从 ¥0.04 起，每多扣 ¥0.03 就多响 1 声，最多 8 声；
         - 每声「吃」间隔 300ms；
         - 3 声及以上（也就是 ¥0.10 起）末尾补一声打嗝。 */
      const DEDUCT_BASE = 0.04;
      const DEDUCT_STEP = 0.03;
      const DEDUCT_MAX = 8;
      const DEDUCT_GAP_MS = 300;
      const DEDUCT_BURP_AFTER_MS = 260;

      const deductCount = (delta) => {
        const amount = Number(delta);
        if (!Number.isFinite(amount) || amount <= 0) return 0;
        /* +1e-6 抵掉 0.07-0.04=0.029999… 这类浮点误差 */
        const extra = Math.floor((amount - DEDUCT_BASE) / DEDUCT_STEP + 0.000001);
        return Math.max(1, Math.min(DEDUCT_MAX, 1 + extra));
      };

      const playDeduct = (delta, force) => {
        const count = deductCount(delta);
        if (!count) return 0;
        for (let i = 0; i < count; i += 1) {
          window.setTimeout(() => { request('deduct', force); }, i * DEDUCT_GAP_MS);
        }
        if (count >= 3) {
          window.setTimeout(
            () => { request('burp', force); },
            (count - 1) * DEDUCT_GAP_MS + DEDUCT_BURP_AFTER_MS,
          );
        }
        return count;
      };

      const playRecharge = () => request('levelup');

      /* 「扣款音效」的试听：固定播一次 ¥0.10 的演示（3 声随机的「吃」），
         打嗝开关开着才在末尾补打嗝（vv 2026-12-08 定的动态试听）。
         3 声「吃」不受「扣款音效」开关影响，方便先调音量。 */
      const auditionDeduct = () => {
        const count = 3;
        for (let i = 0; i < count; i += 1) {
          window.setTimeout(() => { request('deduct', true); }, i * DEDUCT_GAP_MS);
        }
        const withBurp = readAudioConfig().burpSound !== false;
        if (withBurp) {
          window.setTimeout(
            () => { request('burp', true); },
            (count - 1) * DEDUCT_GAP_MS + DEDUCT_BURP_AFTER_MS,
          );
        }
        return count;
      };

      const attachUnlock = () => {
        const run = () => { unlock(); };
        window.addEventListener('pointerdown', run, true);
        window.addEventListener('keydown', run, true);
        return () => {
          window.removeEventListener('pointerdown', run, true);
          window.removeEventListener('keydown', run, true);
        };
      };

      return {
        request,
        playDeduct,
        playRecharge,
        auditionDeduct,
        deductCount,
        attachUnlock,
        preload,
        status: () => ({
          context: Boolean(context),
          state: context ? context.state : 'none',
          unlocked,
          active: active.length,
          queue: queue.length,
          buffers: [...buffers.keys()],
          config: readAudioConfig(),
          /* 探针用：每个 cue 真正开始播的次数 + 当前在播 / 排队的优先级。 */
          played: { ...played },
          lastGain,
          activePriorities: active.map((item) => item.priority),
          queueIds: queue.map((item) => item.id),
        }),
      };
    })();

    const pruneDays = (days) => {
      const cutoff = Date.now() - DAY_CAP * DAY_MS;
      const out = {};
      for (const [key, value] of Object.entries(days || {})) {
        const time = new Date(key + 'T00:00:00').getTime();
        if (!Number.isFinite(time) || time < cutoff) continue;
        out[key] = value;
      }
      return out;
    };

    const capSessions = (items) => {
      const entries = Object.entries(items || {})
        .filter(([, value]) => value && typeof value === 'object')
        .sort((left, right) => (right[1].at || 0) - (left[1].at || 0))
        .slice(0, SESSION_CAP);
      const out = {};
      for (const [key, value] of entries) out[key] = value;
      return out;
    };

    const dayKeysOf = (now) => {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      const keys = [];
      for (let offset = WEEK_DAYS - 1; offset >= 0; offset -= 1) keys.push(dayKeyOf(start.getTime() - offset * DAY_MS));
      return keys;
    };

    const weekSpentOf = (days, now) => {
      let sum = 0;
      for (const key of dayKeysOf(now)) {
        const day = days[key];
        if (day && Number.isFinite(day.spent)) sum += day.spent;
      }
      return round4(sum);
    };

    const measuredDaysOf = (days, now) => {
      let count = 0;
      for (const key of dayKeysOf(now)) {
        const day = days[key];
        if (day && day.samples > 0) count += 1;
      }
      return count;
    };

    const sessionSpentOf = (sessionId) => {
      if (!sessionId) return 0;
      const store = readStore(SESSION_KEY, { v: 1, items: {} });
      const item = store.items && store.items[sessionId];
      return item && Number.isFinite(item.spent) ? item.spent : 0;
    };

    /* 一次采样 = 读当前钱包余额 + 把降低的那部分记进日账本和本会话账本。 */
    const noteSample = (sessionId, balance) => {
      const now = Date.now();
      const ledger = readStore(LEDGER_KEY, { v: 1, lastBalance: null, lastAt: 0, days: {} });
      const days = pruneDays(ledger.days);
      const sessions = readStore(SESSION_KEY, { v: 1, items: {} });
      const items = sessions.items && typeof sessions.items === 'object' ? sessions.items : {};
      const last = typeof ledger.lastBalance === 'number' ? ledger.lastBalance : null;
      let delta = 0;
      if (last !== null && Number.isFinite(balance) && balance < last - 0.0000001) delta = last - balance;
      /* 余额上升 = 充值到账（钱包接口没有别的正向变动）。只用于播提示音，不进账本。 */
      let rise = 0;
      if (last !== null && Number.isFinite(balance) && balance > last + 0.0000001) rise = round4(balance - last);
      const changed = last === null || delta > 0 || last !== balance;
      if (delta > 0) {
        const key = dayKeyOf(now);
        const day = days[key] || { spent: 0, samples: 0 };
        days[key] = { spent: round4((day.spent || 0) + delta), samples: (day.samples || 0) + 1 };
        if (sessionId) {
          const current = items[sessionId] || { spent: 0, at: 0 };
          items[sessionId] = { spent: round4((current.spent || 0) + delta), at: now };
        }
      }
      if (changed) {
        ledger.v = 1;
        ledger.lastBalance = balance;
        ledger.lastAt = now;
        ledger.days = days;
        writeStore(LEDGER_KEY, ledger);
        sessions.v = 1;
        sessions.items = capSessions(items);
        writeStore(SESSION_KEY, sessions);
      }
      return {
        delta,
        rise,
        sessionSpent: sessionId && items[sessionId] ? items[sessionId].spent : 0,
        weekSpent: weekSpentOf(days, now),
        measuredDays: measuredDaysOf(days, now),
      };
    };

    const fmtFull = (value) => {
      const number = Number(value);
      if (!Number.isFinite(number) || number <= 0) return '0';
      return Math.round(number).toLocaleString('en-US');
    };

    const fmtShort = (value) => {
      const number = Math.max(0, Number(value) || 0);
      if (number < 1000) return String(Math.round(number));
      if (number < 1000000) {
        const scaled = number / 1000;
        return (scaled >= 100 ? String(Math.round(scaled)) : String(Math.round(scaled * 10) / 10)) + 'K';
      }
      if (number < 1000000000) {
        const scaled = number / 1000000;
        return (scaled >= 100 ? String(Math.round(scaled)) : String(Math.round(scaled * 10) / 10)) + 'M';
      }
      const scaled = number / 1000000000;
      return (scaled >= 100 ? String(Math.round(scaled)) : String(Math.round(scaled * 10) / 10)) + 'B';
    };

    const moneyText = (value) => {
      const number = Number(value);
      if (!Number.isFinite(number)) return '0.00';
      return Math.max(0, number).toFixed(2);
    };

    function SegChar({ char, width, height }) {
      const digit = SEG_DIGITS[char] ? String(char) : '0';
      const sprite = sevenSprite();
      if (!sprite) {
        const lit = SEG_DIGITS[digit] || '';
        return h('svg', {
          className: 'dsh-fn-seg',
          viewBox: '0 0 44 72',
          width,
          height,
          'aria-hidden': 'true',
        }, Object.keys(SEG_POINTS).map((name) => h('polygon', {
          key: name,
          points: SEG_POINTS[name],
          className: lit.indexOf(name) >= 0 ? 'dsh-fn-on' : 'dsh-fn-off',
        })));
      }
      return h('span', {
        className: 'dsh-fn-seg',
        'aria-hidden': 'true',
        style: {
          width: width + 'px',
          height: height + 'px',
          backgroundImage: 'url(' + sprite + ')',
          backgroundSize: (width * 10) + 'px ' + height + 'px',
          backgroundPosition: (-Number(digit) * width) + 'px 0',
          backgroundRepeat: 'no-repeat',
        },
      });
    }

    function SegNumber({ text, width, height }) {
      const children = [];
      String(text).split('').forEach((char, index) => {
        if (char === '.') {
          children.push(h('span', { key: 'dot' + index, className: 'dsh-fn-dot' }));
          return;
        }
        children.push(h(SegChar, { key: 'digit' + index, char, width, height }));
      });
      return h('span', { className: 'dsh-fn-digits' }, children);
    }

    function Yen({ width, height }) {
      return h('svg', {
        className: 'dsh-fn-yen',
        viewBox: '0 0 44 72',
        width,
        height,
        'aria-hidden': 'true',
      }, h('path', {
        d: 'M10 8 L22 30 L34 8 M22 30 L22 62 M10 38 L34 38 M10 48 L34 48',
        strokeWidth: '4',
        strokeLinecap: 'square',
        strokeLinejoin: 'miter',
      }));
    }

    function Currency({ currency, width, height }) {
      if (currency === '¥') return h(Yen, { width, height });
      return h('span', { className: 'dsh-fn-curtext', style: { fontSize: Math.round(height * 0.62) + 'px' } }, currency || '¥');
    }

    const balanceRead = (ctx) => {
      let busy = false;
      const read = async () => {
        try {
          const account = ctx.remote && ctx.remote.account ? ctx.remote.account : (typeof ctx.get === 'function' ? ctx.get('remote.account') : null);
          if (!account || typeof account.getBalance !== 'function') return null;
          const boot = (typeof window.__DSH_BOOT__ === 'object' && window.__DSH_BOOT__) || {};
          const version = (boot.release && boot.release.version) || boot.version || boot.clientVersion || '0.0.0';
          const result = await account.getBalance({
            version,
            locale: navigator.language || 'zh-CN',
            timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
          });
          if (!result || !result.ok || !result.value || result.value.status !== 'ready') return null;
          const wallets = Array.isArray(result.value.value) ? result.value.value : [];
          const bonusWallets = Array.isArray(result.value.bonusWallets) ? result.value.bonusWallets : [];
          const wallet = wallets.find((item) => item.currency === 'CNY') || wallets[0];
          if (!wallet) return null;
          const bonus = bonusWallets.find((item) => item.currency === wallet.currency);
          const total = (Number(wallet.balance) || 0) + (bonus ? (Number(bonus.balance) || 0) : 0);
          if (!Number.isFinite(total)) return null;
          return { total, currency: wallet.currency === 'USD' ? '$' : '¥' };
        } catch (error) {
          return null;
        }
      };
      return {
        read,
        sample(sessionId) {
          if (busy) return Promise.resolve(null);
          busy = true;
          return read()
            .then((value) => {
              if (!value) return null;
              const info = noteSample(sessionId, value.total);
              return { value: value.total, currency: value.currency, ...info };
            })
            .finally(() => { busy = false; });
        },
      };
    };

    const fetchWeek = (sessionId) => fetch(
      USAGE_ROUTE + '?days=' + WEEK_DAYS + (sessionId ? '&session=' + encodeURIComponent(sessionId) : ''),
      { credentials: 'same-origin', cache: 'no-store' },
    ).then((response) => {
      if (!response.ok) throw new Error('http ' + response.status);
      return response.json();
    }).then((data) => {
      if (!data || data.ok !== true || !Array.isArray(data.days)) throw new Error(data && data.reason ? String(data.reason) : 'bad-payload');
      return data;
    });

    let weekFlight = null;
    const fetchWeekShared = (sessionId) => {
      if (weekFlight) return weekFlight;
      weekFlight = fetchWeek(sessionId).finally(() => { weekFlight = null; });
      return weekFlight;
    };

    const readWeekCache = () => {
      const cached = readStore(WEEK_CACHE_KEY, null);
      if (!cached || cached.ok !== true || !cached.data || !Array.isArray(cached.data.days)) return null;
      return { ok: true, data: cached.data };
    };

    const useOutsideClose = (open, wrapRef, setOpen) => {
      React.useEffect(() => {
        if (!open) return undefined;
        const onDown = (event) => {
          const node = wrapRef.current;
          if (node && !node.contains(event.target)) setOpen(false);
        };
        const onKey = (event) => {
          if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('keydown', onKey);
        return () => {
          document.removeEventListener('pointerdown', onDown, true);
          document.removeEventListener('keydown', onKey);
        };
      }, [open, wrapRef, setOpen]);
    };

    function UsageBars({ days, spendDays }) {
      const max = Math.max(1, ...days.map((day) => day.totalTokens || 0));
      const heights = days.map((day) => Math.max(2, Math.round(((day.totalTokens || 0) / max) * 28)));
      return h('div', { className: 'dsh-fn-chart' },
        h('div', { className: 'dsh-fn-bars' }, days.map((day, index) => {
          const spend = spendDays && spendDays[day.date];
          const title = day.date + ' · ' + fmtFull(day.totalTokens) + ' tokens'
            + (spend && spend.spent > 0 ? ' · ¥' + moneyText(spend.spent) : '');
          return h('div', {
            key: day.date,
            className: 'dsh-fn-barwrap',
            title,
          },
          h('span', { className: 'dsh-fn-value' }, fmtShort(day.totalTokens)),
          h('div', {
            className: 'dsh-fn-bar' + (day.totalTokens > 0 ? '' : ' dsh-fn-bar-empty'),
            style: { height: heights[index] + 'px' },
          }));
        })),
        h('div', { className: 'dsh-fn-axis' }),
        h('div', { className: 'dsh-fn-days' }, days.map((day) => h('span', {
          key: day.date,
          className: 'dsh-fn-day',
        }, WEEK_LABELS[new Date(day.date + 'T00:00:00').getDay()]))));
    }

    function Amount({ unavailable, currency, value }) {
      if (unavailable) return h('span', { className: 'dsh-fn-dash' }, '—');
      return [
        h(Currency, { key: 'cur', currency, width: 16, height: 26 }),
        h(SegNumber, { key: 'num', text: moneyText(value), width: 16, height: 26 }),
      ];
    }

    function UsagePanel({ balance, currency, sessionSpent, weekSpent, measuredDays, spendDays, weekData }) {
      const week = weekData && weekData.ok ? weekData.data : null;
      const weekTokenTotal = week ? week.totalTokens || 0 : null;
      const dayList = week ? week.days : dayKeysOf(Date.now()).map((date) => ({ date, totalTokens: 0 }));
      const weekSpendShown = measuredDays > 0 ? weekSpent : null;
      const sessionUnavailable = balance === null && sessionSpent <= 0;
      return h('div', { className: 'dsh-fn-panel', role: 'dialog', 'aria-label': '本会话与最近七天用量' },
        h('span', { className: 'dsh-fn-corner', 'data-c': 'tl' }),
        h('span', { className: 'dsh-fn-corner', 'data-c': 'tr' }),
        h('span', { className: 'dsh-fn-corner', 'data-c': 'bl' }),
        h('span', { className: 'dsh-fn-corner', 'data-c': 'br' }),
        h('div', { className: 'dsh-fn-head' },
          h('span', { className: 'dsh-fn-cap' }, '本会话已使用余额')),
        h('div', { className: 'dsh-fn-amount' }, h(Amount, { unavailable: sessionUnavailable, currency, value: sessionSpent })),
        h('div', { className: 'dsh-fn-rule' }),
        h('div', { className: 'dsh-fn-head' },
          h('span', { className: 'dsh-fn-cap' }, '最近 7 天已使用余额')),
        h('div', { className: 'dsh-fn-amount' }, h(Amount, { unavailable: weekSpendShown === null, currency, value: weekSpent || 0 })),
        h('div', { className: 'dsh-fn-weektokens' }, weekTokenTotal === null
          ? (weekData && weekData.ok === false ? 'token 统计不可用' : 'token 统计载入中…')
          : fmtFull(weekTokenTotal) + ' tokens'),
        h(UsageBars, { days: dayList, spendDays }));
    }

    function SessionSpendPill(props) {
      const { sessionId, sample } = props;
      const [open, setOpen] = React.useState(false);
      const [balance, setBalance] = React.useState(null);
      const [currency, setCurrency] = React.useState('¥');
      const [sessionSpent, setSessionSpent] = React.useState(() => sessionSpentOf(sessionId));
      const [weekSpent, setWeekSpent] = React.useState(0);
      const [measuredDays, setMeasuredDays] = React.useState(0);
      const [weekData, setWeekData] = React.useState(() => readWeekCache());
      const wrapRef = React.useRef(null);

      React.useEffect(() => {
        let alive = true;
        const run = () => {
          Promise.resolve(sample(sessionId)).then((info) => {
            if (!alive || !info) return;
            setBalance(info.value);
            setCurrency(info.currency || '¥');
            setSessionSpent(info.sessionSpent);
            setWeekSpent(info.weekSpent);
            setMeasuredDays(info.measuredDays);
            if (Number(info.delta) > 0.0000001) {
              try { audioEngine.playDeduct(info.delta); } catch (error) { /* 声音失败不影响读数 */ }
            }
            /* 充值到账：余额比上次记录高，播一声升级音。 */
            if (Number(info.rise) > 0.0000001) {
              try { audioEngine.playRecharge(); } catch (error) { /* 声音失败不影响读数 */ }
            }
          }).catch(() => {});
        };
        run();
        const timer = window.setInterval(run, SAMPLE_MS);
        const onVisible = () => { if (!document.hidden) run(); };
        let burst = [];
        const clearBurst = () => {
          burst.forEach((id) => window.clearTimeout(id));
          burst = [];
        };
        const onRefresh = () => {
          clearBurst();
          run();
          /* 平台的扣费结算是异步的：回合结束后隔 1.6s 补采几次，
             别等 15 秒的兜底轮询才响扣款音。 */
          for (let i = 1; i <= 4; i += 1) {
            burst.push(window.setTimeout(() => { if (alive) run(); }, i * 1600));
          }
        };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('dsh-exv-refresh-balance', onRefresh);
        return () => {
          alive = false;
          window.clearInterval(timer);
          clearBurst();
          document.removeEventListener('visibilitychange', onVisible);
          window.removeEventListener('dsh-exv-refresh-balance', onRefresh);
        };
      }, [sessionId, sample]);

      /* 组件一挂载就预取一次 7 天数据（宿主有磁盘缓存，通常几十毫秒），
         这样点开面板时不再现场等一次扫描。 */
      React.useEffect(() => {
        let alive = true;
        fetchWeekShared(sessionId).then((data) => {
          writeStore(WEEK_CACHE_KEY, { ok: true, at: Date.now(), data });
          if (alive) setWeekData({ ok: true, data });
        }).catch(() => {});
        return () => { alive = false; };
      }, [sessionId]);

      React.useEffect(() => {
        if (!open) return undefined;
        let alive = true;
        const load = () => {
          fetchWeekShared(sessionId).then((data) => {
            writeStore(WEEK_CACHE_KEY, { ok: true, at: Date.now(), data });
            if (alive) setWeekData({ ok: true, data });
          }).catch(() => {
            if (alive) setWeekData((previous) => (previous && previous.ok ? previous : { ok: false }));
          });
        };
        load();
        const timer = window.setInterval(load, 60000);
        return () => {
          alive = false;
          window.clearInterval(timer);
        };
      }, [open, sessionId]);

      useOutsideClose(open, wrapRef, setOpen);

      const value = balance === null && sessionSpent <= 0 ? '—' : moneyText(sessionSpent);

      return h('span', { className: 'dsh-fn-wrap', ref: wrapRef, 'data-dsh-fn': '1', 'data-session': sessionId || '', style: { order: 99 } },
        h('button', {
          type: 'button',
          className: 'dsh-fn-pill',
          'aria-expanded': open ? 'true' : 'false',
          'aria-label': '会话消耗余额 ' + value,
          title: '会话消耗余额（点击展开最近七天）',
          onClick: () => setOpen((next) => !next),
        },
        h('span', { className: 'dsh-fn-pill-label' }, '会话消耗余额:'),
        h('span', { className: 'dsh-fn-pill-value' }, value)),
        open ? h(UsagePanel, {
          balance, currency, sessionSpent, weekSpent, measuredDays, weekData,
          spendDays: (readStore(LEDGER_KEY, {}).days) || {},
        }) : null);
    }

    /* 功能增强包在基座「背景编辑」里的那一页：
       声音（根）→ 组件音效（子）→ 总音量 + 「余额组件」大类（扣款 / 打嗝 / 充值）。
       数据独立存 dsh-exv-fn.audio.v1，不进预设；开关走基座的 保存 / 应用，
       音量滑条标了 live（拖动即落盘），拖完直接点「试听」听到的就是新音量。 */
    const registerFunctionPack = () => {
      const list = Array.isArray(window.__DSH_EXV_FUNCTION_PACKS__)
        ? window.__DSH_EXV_FUNCTION_PACKS__
        : (window.__DSH_EXV_FUNCTION_PACKS__ = []);
      const pack = {
        id: 'dsh-exv-theme-function',
        title: '功能增强包',
        sections: [
          {
            id: 'sound',
            title: '声音',
            icon: 'sound',
            children: [
              {
                id: 'sfx',
                title: '组件音效',
                /* 第40棒：vv 要求这个子节点不要图标（它跟父节点「声音」在同一页里，图标反而重复） */
                icon: 'none',
                rows: [
                  { type: 'slider', key: 'master', label: '总音量', min: 0, max: 200, unit: '%', defaultValue: 100, live: true },
                  { type: 'group', text: '余额组件' },
                  { type: 'group', text: '扣款音效' },
                  { type: 'switch', key: 'deductSound', label: '启用' },
                  { type: 'slider', key: 'deductVolume', label: '音量', min: 0, max: 100, unit: '%', defaultValue: 100, live: true },
                  { type: 'button', key: 'auditionDeduct', label: '试听', button: '播放一次', onClick: () => { audioEngine.auditionDeduct(); } },
                  { type: 'group', text: '打嗝' },
                  { type: 'switch', key: 'burpSound', label: '启用' },
                  { type: 'slider', key: 'burpVolume', label: '音量', min: 0, max: 100, unit: '%', defaultValue: 100, live: true },
                  { type: 'button', key: 'auditionBurp', label: '试听', button: '播放一声', onClick: () => { audioEngine.request('burp', true); } },
                  { type: 'group', text: '充值音效' },
                  { type: 'switch', key: 'rechargeSound', label: '启用' },
                  { type: 'slider', key: 'levelupVolume', label: '音量', min: 0, max: 100, unit: '%', defaultValue: 100, live: true },
                  { type: 'button', key: 'auditionLevelup', label: '试听', button: '播放一声', onClick: () => { audioEngine.request('levelup', true); } },
                  { type: 'hint', text: '实际音量 = 总音量 × 各部分音量（例如总 150% × 扣款 40% = 60%）。总音量 100% 以上是额外增益，最高 200%。扣费保底 1 声「吃」；从 ¥0.04 起每多扣 ¥0.03 加 1 声，最多 8 声，每声间隔 0.3s；3 声及以上（¥0.10 起）末尾补一声打嗝。「扣款音效」的试听固定播 3 声「吃」，打嗝开关开着才补打嗝；试听本身不受启用开关影响。' },
                ],
              },
            ],
          },
          {
            /* 3.0final（第40棒，vv 2026-12-08 定）：播放器自己的设置根，没有子节点，所有播放器设置都放这里。
               数据独立存 dsh-exv-fn.player.v1，不进预设；布局档位走草稿 / 保存 / 应用。
               2026-12-08 晚：红心整条线撤掉（取消收藏检测不出来）；歌词开关从这一页挪到了组件上的 LRC 按钮。 */
            id: 'player',
            title: '播放器',
            icon: 'player',
            rows: [
              { type: 'group', text: '布局' },
              { type: 'segmented', key: 'layout', label: '样式', options: PLAYER_LAYOUTS.map((item, index) => ({ id: String(index), label: item.label })) },
              { type: 'hint', text: '布局决定完整模式下「封面 / 歌名 / 控制 / 歌词」怎么排；现在只有「默认」一种，以后加的版式会出现在这排档位上，预览也会一起补。歌词开关不在这里——组件左下角那颗 LRC 按钮就是（打开时高亮、歌词显示；关掉时卡片高度自动收短，再打开会还原成关之前的高度）。' },
              { type: 'hint', text: '本地模式：同名 .lrc 会优先使用；没有歌词文件时，按「歌手 + 歌名」去网易云搜索自动补一份（会核对歌手，同名不同歌手不会拿错封面 / 歌词；网络不通 / 搜不到就保持纯音乐文案）。封面优先读音频内嵌的（MP3 ID3 / FLAC PICTURE），没有就找同目录的 cover / folder / front / album / 同名图片；旧版扫进来的曲目重新导入一次同一文件夹即可补上封面（不会重复添加）。播放列表行尾的小点可以拖动排序。' },
              { type: 'hint', text: '进度说明：网易云桌面版只把歌名 / 歌手 / 播放状态同步给系统（SMTC），从来不写播放进度——实测它的时间轴永远是 0（位置、总时长、可跳转范围全是 0；系统标记为「不支持位置」；时间戳一次都没更新过）。所以歌词只能按「换歌开始计时」推算：暂停会停表、换歌会归零，但中途拖动进度条不会被感知。现在遇到「中途接上」的情况（刚切到链接模式 / 宿主刚启动），组件会自动收起歌词、在 LRC 按钮右侧提示「歌词无法同步，下一首即恢复」，换歌后自动恢复；这一首想强行看可以点 LRC。想精确同步只能让客户端自己上报进度，目前没有其它可行来源。' },
            ],
          },
          {
            /* 3.0final（第40棒，vv 2026-12-08 定）：全局字体替换。
               两个分支：常用（不区分中英文，一个字体统一界面）/ 科幻（英文、中文分开换，两排都没有「默认」档）。
               切分支时只显示本分支的档位；非系统字体随包内嵌。改完点「应用 / 保存」立即生效，
               存 dsh-exv-fn.font.v1（v2），不进预设。 */
            id: 'font',
            title: '字体',
            icon: 'font',
            rows: [
              { type: 'group', text: '字体方案' },
              { type: 'segmented', key: 'fontMode', label: '方案', options: [{ id: 'common', label: '常用' }, { id: 'scifi', label: '科幻' }] },
              { type: 'group', text: '常用字体（不区分中英文）', hidden: (values) => values.fontMode === 'scifi' },
              { type: 'segmented', key: 'fontCommon', label: '字体', options: fontOptionsOf(FONT_COMMON_PRESETS, null), hidden: (values) => values.fontMode === 'scifi' },
              { type: 'group', text: '科幻 · 英文', hidden: (values) => values.fontMode !== 'scifi' },
              { type: 'segmented', key: 'fontLatin', label: '字体', options: fontOptionsOf(FONT_LATIN_PRESETS, null), hidden: (values) => values.fontMode !== 'scifi' },
              { type: 'group', text: '科幻 · 中文', hidden: (values) => values.fontMode !== 'scifi' },
              { type: 'segmented', key: 'fontCjk', label: '字体', options: fontOptionsOf(FONT_CJK_PRESETS, null), hidden: (values) => values.fontMode !== 'scifi' },
              { type: 'custom', key: 'fontPreview', render: (values) => fontPreviewNode(values) },
              { type: 'hint', text: '「常用」只有一个字体档位，用它统一整个界面（全是 Windows 自带、零体积）；「科幻」是英文、中文分开换，两排只放这套主题自己的字体，没有「默认」档。两个分支各自记着选择，来回切不会丢。预览只是示意，点「应用 / 保存」后立刻套到整个界面上，不用重启；代码块、公式和特殊字标保持它们自己的字体。Borda / 方正大标宋 / 方正宋三 / 方正细等线 随包自带字体文件，本机没装也能用。' },
            ],
          },
        ],
        get: () => {
          const config = readAudioConfig();
          const player = readPlayerConfig();
          const font = readFontConfig();
          return {
            deductSound: config.deductSound,
            burpSound: config.burpSound,
            rechargeSound: config.rechargeSound,
            master: config.master,
            deductVolume: config.parts.deduct,
            burpVolume: config.parts.burp,
            levelupVolume: config.parts.levelup,
            lyrics: player.lyrics,
            layout: player.layout,
            fontMode: font.mode,
            fontCommon: font.common,
            fontLatin: font.latin,
            fontCjk: font.cjk,
          };
        },
        set: (patch) => {
          if (!patch || typeof patch !== 'object') return;
          const next = {};
          for (const key of AUDIO_BOOL_KEYS) {
            if (typeof patch[key] === 'boolean') next[key] = patch[key];
          }
          for (const key of AUDIO_NUMERIC_KEYS) {
            if (patch[key] !== undefined) next[key] = clampVolume(patch[key], AUDIO_NUMERIC_MAX[key] || 100);
          }
          if (Object.keys(next).length) writeAudioConfig(next);
          const playerPatch = {};
          if (typeof patch.lyrics === 'boolean') playerPatch.lyrics = patch.lyrics;
          if (patch.layout !== undefined) playerPatch.layout = patch.layout;
          if (Object.keys(playerPatch).length) writePlayerConfig(playerPatch);
          const fontPatch = {};
          if (patch.fontMode !== undefined) fontPatch.mode = patch.fontMode;
          if (patch.fontCommon !== undefined) fontPatch.common = patch.fontCommon;
          if (patch.fontLatin !== undefined) fontPatch.latin = patch.fontLatin;
          if (patch.fontCjk !== undefined) fontPatch.cjk = patch.fontCjk;
          if (Object.keys(fontPatch).length) writeFontConfig(fontPatch);
        },
        /* 科幻两排没有「默认」档：草稿里的值必须是真字体，缺了就用第一支（Bahnschrift / 黑体） */
        normalize: (draft) => {
          const next = Object.assign({}, draft || {});
          if (next.fontMode !== 'scifi') next.fontMode = 'common';
          if (!FONT_LATIN_PRESETS.some((item) => item.id === next.fontLatin)) next.fontLatin = FONT_LATIN_PRESETS[0].id;
          if (!FONT_CJK_PRESETS.some((item) => item.id === next.fontCjk)) next.fontCjk = FONT_CJK_PRESETS[0].id;
          return next;
        },
        defaults: () => ({
          deductSound: true,
          burpSound: true,
          rechargeSound: true,
          master: 100,
          deductVolume: 100,
          burpVolume: 100,
          levelupVolume: 100,
          lyrics: true,
          layout: 0,
          fontMode: 'common',
          fontCommon: 'default',
          fontLatin: FONT_LATIN_PRESETS[0].id,
          fontCjk: FONT_CJK_PRESETS[0].id,
        }),
      };
      const index = list.findIndex((item) => item && item.id === pack.id);
      if (index >= 0) list[index] = pack;
      else list.push(pack);
    };

    /* ---- 音乐播放器：通过本体的外部 HUD 组件扩展点注册 ---------------------
       2026-12-09（第41棒，vv 的口径）：模式不再挂在组件编辑里 —— 只剩一个「音乐播放器」组件，
       来源（链接 / 本地）由组件标题栏右上角的开关切；极简模式删掉（关歌词 = 极简）。
       链接模式走宿主 /dsh-exv-fn/music 路由（SMTC 读播状态 + 网易云搜索拿封面/歌词）；
       本地模式走宿主 /dsh-exv-fn/music/local/* 路由（目录扫描 / 单文件登记 / 带 Range 的音频流）。
       独立性：包不在时本体什么都看不到；本体不在时这里只往数组里放一条定义。 */
    const MUSIC_WIDGET_ID = 'dsh-exv-fn-music';
    const MUSIC_RATIO_KEY = 'dsh-exv-fn-widget-music-ratio';
    const MUSIC_SIZE_KEY = 'dsh-exv-fn-widget-music-size';
    /* 歌词开 / 关时记「展开态的高度」，关歌词把卡片收短、开歌词再还原（第40棒最后一改）。 */
    const MUSIC_BASE_SIZE_KEY = 'dsh-exv-fn-widget-music-base';
    /* 模式删除后尺寸统一按这一个 key 存（本体那边 mode 会回落到 'full'）。 */
    const MUSIC_SIZE_MODE = 'full';
    const MUSIC_DEFAULT_SIZE = { w: 320, h: 190 };
    /* 关歌词后的设计高度（320×123），比例缩放用它当基准，避免一关歌词整块缩水 */
    const MUSIC_COMPACT_H = 123;
    const MUSIC_MIN_H = 72;
    const MUSIC_STATE_ROUTE = '/dsh-exv-fn/music';
    const MUSIC_ACTION_ROUTE = '/dsh-exv-fn/music/action';
    const MUSIC_POLL_MS = 500;
    const MUSIC_LYRIC_ROUTE = '/dsh-exv-fn/music/lyric';
    const MUSIC_LOCAL_LIB = '/dsh-exv-fn/music/local';
    const MUSIC_LOCAL_SCAN = '/dsh-exv-fn/music/local/scan';
    const MUSIC_LOCAL_ADD = '/dsh-exv-fn/music/local/add';
    const MUSIC_LOCAL_REMOVE = '/dsh-exv-fn/music/local/remove';
    const MUSIC_LOCAL_STREAM = '/dsh-exv-fn/music/local/stream';
    const MUSIC_LOCAL_LRC = '/dsh-exv-fn/music/local/lrc';
    const MUSIC_LOCAL_COVER = '/dsh-exv-fn/music/local/cover';
    const MUSIC_LOCAL_ORDER = '/dsh-exv-fn/music/local/reorder';
    /* 歌词滚动的三个常量：行高必须和 CSS 里 .dsh-fn-music-lyric-line 的 height 一致；
       LEAD 提前一点点切行，抵消 500ms 轮询 + 网络造成的滞后；缓存上限按歌曲数算。 */
    const MUSIC_LYRIC_LINE_H = 17;
    const MUSIC_LYRIC_LEAD = 0.12;
    const MUSIC_LYRIC_CACHE = 12;
    /* 本地音频的 MIME 表：blob 兜底播放要用（HTTP 流不可 seek 时把整首换成 blob）。 */
    const MUSIC_AUDIO_MIME = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
    const musicMimeOf = (name) => {
      const base = String(name || '').toLowerCase();
      const dot = base.lastIndexOf('.');
      return dot >= 0 ? (MUSIC_AUDIO_MIME[base.slice(dot)] || 'audio/mpeg') : 'audio/mpeg';
    };

    /* 两种高度的计算口径（320 宽的设计值，按宽度等比）：
       compact = 关歌词的紧凑高度；expanded = 歌词展开高度。
       防穿帮收起 / 手动开关 LRC / 尺寸自愈都用这一对函数，避免各处各算一套。 */
    const compactHeightOf = (width) => Math.max(MUSIC_MIN_H, Math.round(MUSIC_COMPACT_H * Math.max(1, width) / MUSIC_DEFAULT_SIZE.w));
    const expandedHeightOf = (width) => Math.max(MUSIC_DEFAULT_SIZE.h, Math.round(MUSIC_DEFAULT_SIZE.h * (Math.max(1, width) / MUSIC_DEFAULT_SIZE.w)));

    const musicClock = (seconds) => {
      const value = Math.max(0, Math.floor(Number(seconds) || 0));
      const minutes = Math.floor(value / 60);
      const rest = value % 60;
      return (minutes < 10 ? '0' : '') + minutes + ':' + (rest < 10 ? '0' : '') + rest;
    };

    /* 组件标题：优先用本体的标题工厂（英文走本体字母集、中文用本体字体，
       和时钟 / 峰谷 / 余额的标题逐像素一致）；本体没给这个口子就降级成纯文本。 */
    const musicTitle = (en, cn) => {
      let factory = null;
      try { factory = window.__DSH_EXV_WIDGET_TITLE__; } catch (error) { factory = null; }
      if (typeof factory === 'function') {
        try {
          const node = factory(en, cn);
          if (node) return node;
        } catch (error) { /* fall through to the text fallback */ }
      }
      return h('div', { className: 'dsh-fn-music-title-fallback' },
        h('span', { className: 'dsh-fn-music-title-en' }, en),
        cn ? h('span', { className: 'dsh-fn-music-title-cn' }, cn) : null);
    };

    /* LRC 字样不再用本体的 LED 字母集（图集把主色烤死、6×10 也糊），改回普通文本 ——
       这样它跟着全局字体设置走，换字体时这颗按钮的字母也会一起变。 */
    const musicLrcText = () => h('span', { className: 'dsh-fn-music-lrc-text' }, 'LRC');

    /* 播放器尺寸：主题按「模式 → 尺寸」的 JSON 存在 MUSIC_SIZE_KEY 里。
       模式删掉之后只写 MUSIC_SIZE_MODE（'full'）这一格，旧的多余 key 留在存储里不用管。 */
    const readMusicSizeStore = () => {
      const stored = readStore(MUSIC_SIZE_KEY, null);
      if (stored && typeof stored === 'object' && stored.modes && typeof stored.modes === 'object') {
        return { v: 2, modes: Object.assign({}, stored.modes) };
      }
      if (stored && Number.isFinite(stored.w) && Number.isFinite(stored.h)) {
        return { v: 2, modes: { [MUSIC_SIZE_MODE]: { w: stored.w, h: stored.h } } };
      }
      return { v: 2, modes: {} };
    };
    const writeMusicSize = (size) => {
      if (!size || !Number.isFinite(size.w) || !Number.isFinite(size.h)) return;
      const store = readMusicSizeStore();
      store.modes[MUSIC_SIZE_MODE] = { w: Math.round(size.w), h: Math.round(size.h) };
      writeStore(MUSIC_SIZE_KEY, store);
      /* 派发同一个事件：本体收到后会重读组件列表和尺寸，卡片立刻按新高度重排。 */
      try { window.dispatchEvent(new CustomEvent(WIDGET_PLUGIN_EVENT)); } catch (error) { /* ignore */ }
    };

    /* 控制按钮的图标：全部自己画（12×12，细线 / 方端），和主题的直线风格一致。
       - 上一首 / 下一首：简单一个 "<" ">"；
       - 暂停：两根竖条（保持原来的样子，画在正中间）；
       - 播放：空心三角。 */
    const MUSIC_ICON_PROPS = {
      viewBox: '0 0 12 12', width: '12', height: '12', fill: 'none',
      stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'square', strokeLinejoin: 'miter',
      'aria-hidden': 'true',
    };
    const musicIconPrev = () => h('svg', MUSIC_ICON_PROPS, h('path', { d: 'M7.6 2.4 4 6l3.6 3.6' }));
    const musicIconNext = () => h('svg', MUSIC_ICON_PROPS, h('path', { d: 'M4.4 2.4 8 6l-3.6 3.6' }));
    const musicIconPause = () => h('svg', MUSIC_ICON_PROPS,
      h('rect', { x: '4', y: '2.6', width: '1.5', height: '6.8', fill: 'currentColor', stroke: 'none' }),
      h('rect', { x: '6.5', y: '2.6', width: '1.5', height: '6.8', fill: 'currentColor', stroke: 'none' }));
    const musicIconPlay = () => h('svg', MUSIC_ICON_PROPS,
      h('path', { d: 'M4.4 2.5 9.2 6l-4.8 3.5Z', fill: 'none', stroke: 'currentColor' }));

    /* 播放列表按钮 / 播放顺序按钮的图标：自己画（12×12 细线）。 */
    const musicIconList = () => h('svg', MUSIC_ICON_PROPS,
      h('path', { d: 'M2.2 3h7.6M2.2 6h7.6M2.2 9h7.6' }));
    /* 播放顺序的三张图标（vv 2026-12-10 亲绘）：图一 = 随机，图二 = 顺序（列表循环），
       图三 = 单曲循环。给的是「图案本身」的紧裁切，这里取 alpha 当 mask 贴进按钮：
       等比、居中、四周留白；颜色跟 currentColor，悬停反色时自动跟着变。 */
    /* 三张图标的 alpha mask（128px 宽，14 倍超采样；颜色由 currentColor 给） */
    const MUSIC_ORDER_MASKS = {
      shuffle: 'data:image/png;base64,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',
      loop: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABTCAYAAABXlA9KAAACHklEQVR42u2dL07EQBhHX7cbBHfAIEk4AyFgOAAhCDyWAJcAPFfAcwQcBoMkuxAEB0BB2i1ip8kaBP0/9L1kk13RtDvfm6/TjvglRVEUyGiZOAQKIAogCiAKIAogCiAKIAogCiAKIP+daY1jCyAHkvBduqcc+0nVyZy4GWQHqDLzE+ADeHQIB9EBNoHtldq0KkAejnsAjqzBIDgFbldq08kaYA1Iwye3Br118AxY73MRiAL0egvIgYWPgaIAogCiAKIAogCiAKIAogCiAKIAogCiAKIAogCiAKIAogCiAArgECiAKIAogCiAKIAogCiAKIAogCiAKIAogCiAKIAogCiAKIAogCiAKIAogCiAKIAogCiAKIAogCiAMIrUsCQcn/41p6YGOXEllLU9NtO6E7mOAF8s40oy59Gv3bXtJJVy7D+7FKC0bQs4C78XLf/RMg3rHnjp6Jx1Z34OHAIb4VqTFs+zU7UTxJYbeAzcrYQlDTnI6RK4GkNyaFf3/jTcdmJI8SqLn1XJ8qvYlSd9LQLpKB2ry8VmU8Uf+jX7GDjm4itAcwuxDLiIrfgK0Nyj3jlwHVvxFaD+zF8AJ8AN8B1uBYmvgsdBubp/AmYss5Rz9wLGQ/ly5xnYB+YxBmkrQH0J0lD8KCVQABp7STULErzGJIECNCfBNEiwB7zFIoEC0OjOXNkJdlluWqUD37RSgJY6wRw4AN7DQnGwEvwABOdoLm1jmz8AAAAASUVORK5CYII=',
      one: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABTCAYAAABXlA9KAAABWklEQVR42u3dsU3DQBiG4e8ISExBi2gYhx3YgY4dYAqGYATWQGIAJJuj4JBcREjERxyT55EiJYWb3OuznRR/qbXWcLROfAUCQAAIAAEgAASAABAAAkAA/HenM46tST58hQeh7HoyF38G2QF2OfNLktckL+29iJY782uSiySXk7X50wDGdtxzkhtrcBBukzxM1mYv9wBnSTbtNVqDxXbwIcn5UjeB42RXYJlLwDjnEuwx0O8ACAABIAAEgAAQAAJAAAgAASAABIAAEAACQAAIAAEgAASAABAAAkAACAABIAAEgAAQAAJAAAgAASAABIAAEAACQAAIAAEgAASAABAAWdXUsNKO3/x2Tg35aRxPXUsA7/kaVzJYt+PaAb4vG9dJ7tpn8wP7eEzyts9JbHMCuEpyb826elpDANkyNIo+hjXeBJKuU8A8BiIABIAAEAACQAAIAAEgAARAT5+rNys9FhZnagAAAABJRU5ErkJggg==',
    };
    const MUSIC_ORDER_ASPECT = { shuffle: 1.7219, loop: 1.5428, one: 1.5473 };
    const MUSIC_ORDER_ICON_W = 15;
    const musicOrderIcon = (orderId) => {
      const key = orderId === 'shuffle' ? 'shuffle' : (orderId === 'one' ? 'one' : 'loop');
      const aspect = MUSIC_ORDER_ASPECT[key] || 1.6;
      const url = 'url("' + MUSIC_ORDER_MASKS[key] + '")';
      return h('span', {
        className: 'dsh-fn-music-modeicon',
        'data-order': key,
        style: {
          width: 'calc(' + MUSIC_ORDER_ICON_W + 'px * var(--dsh-fn-music-s, 1))',
          height: 'calc(' + (MUSIC_ORDER_ICON_W / aspect).toFixed(2) + 'px * var(--dsh-fn-music-s, 1))',
          WebkitMaskImage: url,
          maskImage: url,
          WebkitMaskSize: '100% 100%',
          maskSize: '100% 100%',
          WebkitMaskRepeat: 'no-repeat',
          maskRepeat: 'no-repeat',
          WebkitMaskPosition: 'center',
          maskPosition: 'center',
        },
        'aria-hidden': 'true',
      });
    };
    const musicIconVolume = (value) => {
      const level = clampPlayerVolume(value);
      const parts = [h('path', { key: 'body', d: 'M2 4.6h1.9L6.6 2.2v7.6L3.9 7.4H2Z' })];
      if (level <= 0.001) {
        parts.push(h('path', { key: 'mute', d: 'M8.1 4.4l2.6 3.2M10.7 4.4l-2.6 3.2' }));
      } else {
        parts.push(h('path', { key: 'wave1', d: 'M8.1 4.3a2.4 2.4 0 0 1 0 3.4' }));
        if (level >= 0.55) parts.push(h('path', { key: 'wave2', d: 'M9.6 2.9a4.5 4.5 0 0 1 0 6.2' }));
      }
      return h('svg', MUSIC_ICON_PROPS, parts);
    };
    /* 播放列表窗口右上三颗按钮（+文件 / +文件夹 / ×关闭 → 图标）*/
    const musicIconFile = () => h('svg', MUSIC_ICON_PROPS,
      h('path', { d: 'M2.2 1.7h3.1l1.9 1.9v5.6H2.2Z' }),
      h('path', { d: 'M5.3 1.7v1.9h1.9' }),
      h('path', { d: 'M9.8 7.7v2.6M8.5 9h2.6' }));
    const musicIconFolder = () => h('svg', MUSIC_ICON_PROPS,
      h('path', { d: 'M1.8 3.3h2.7l.9 1.1h4v5.1H1.8Z' }),
      h('path', { d: 'M10.2 7.7v2.6M8.9 9h2.6' }));
    const musicIconClose = () => h('svg', MUSIC_ICON_PROPS,
      h('path', { d: 'M3 3l6 6M9 3l-6 6' }));

    /* 播放列表悬浮窗（vv 2026-12-09）：照背景配置菜单那种可拖动的小窗，挂到 body 上，
       拖标题栏移动、位置记在本地；两个导入入口都收进这扇窗里。 */
    const MUSIC_LIST_POS_KEY = 'dsh-exv-fn-music-list-pos';
    /* 播放列表窗口的设计宽度（2K / 界面比例 100% 下）；和 CSS 里的 width 保持一致。 */
    const MUSIC_FLOAT_WIDTH = 340;

    function MusicPlaylistFloat(props) {
      const [pos, setPos] = React.useState(null);
      const dragRef = React.useRef(null);
      const posRef = React.useRef(null);
      posRef.current = pos;
      const listRef = React.useRef(null);
      const rowDragRef = React.useRef(null);
      const suppressRowClickRef = React.useRef(false);
      /* 界面比例（背景设置里的 1K / 2K / 4K）：本体把它算成 --dsh-ui（0.75 / 1 / 1.35），
         挂在 documentElement 上。播放列表 portal 到 body、不跟着组件缩放，
         所以这里自己乘一次，窗口、图标、字号一起跟着界面比例走。 */
      const uiFactor = (() => {
        try {
          const value = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--dsh-ui'));
          return Number.isFinite(value) && value > 0 ? value : 1;
        } catch (error) { return 1; }
      })();
      /* 界面比例沿用本体的口径：几何（宽高 / 间距 / 图标尺寸）跟 --dsh-ui 走，字号不动。
         所以 zoom 只吃组件自己的缩放，界面比例在 CSS 里用 calc(... * var(--dsh-ui)) 展开。 */
      const zoomFactor = props.scale || 1;
      const floatMaxH = Math.min(
        Math.round(520 * uiFactor),
        Math.max(220, Math.floor(((window.innerHeight || 900) - 40) / Math.max(0.2, zoomFactor)))
      );
      React.useEffect(() => {
        if (pos) return;
        let saved = null;
        try { saved = readStore(MUSIC_LIST_POS_KEY, null); } catch (error) { saved = null; }
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
          /* 老位置要按新宽度 / 界面比例夹一下，别让窗口跑到屏幕外只剩一角 */
          setPos({
            x: Math.max(8, Math.min(window.innerWidth - 80, saved.x)),
            y: Math.max(8, Math.min(window.innerHeight - 60, saved.y)),
          });
          return;
        }
        const host = typeof document !== 'undefined' ? document.querySelector('[data-widget-id="' + MUSIC_WIDGET_ID + '"]') : null;
        const rect = host ? host.getBoundingClientRect() : null;
        const width = MUSIC_FLOAT_WIDTH * (props.scale || 1) * uiFactor;
        const x = rect
          ? Math.max(12, Math.min(window.innerWidth - width - 12, rect.right + 14))
          : Math.max(12, window.innerWidth - width - 40);
        const y = rect ? Math.max(12, Math.min(window.innerHeight - 160, rect.top)) : 120;
        setPos({ x, y });
      }, [pos]);
      React.useEffect(() => {
        const move = (event) => {
          const drag = dragRef.current;
          if (!drag) return;
          setPos({
            x: Math.max(0, Math.min(window.innerWidth - 80, drag.x + event.clientX - drag.px)),
            y: Math.max(0, Math.min(window.innerHeight - 40, drag.y + event.clientY - drag.py)),
          });
        };
        const up = () => {
          if (!dragRef.current) return;
          dragRef.current = null;
          try { if (posRef.current) writeStore(MUSIC_LIST_POS_KEY, posRef.current); } catch (error) { /* ignore */ }
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
        return () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
        };
      }, []);
      const startDrag = (event) => {
        const base = pos || { x: 0, y: 0 };
        dragRef.current = { x: base.x, y: base.y, px: event.clientX, py: event.clientY };
      };

      /* ---- 行拖拽排序（照小本本待办的交互：只动 transform，松手再改顺序） ----
         行等高，拖起一行时按「视觉中心」算目标位，其余行让位；松手把新顺序交给宿主落盘。 */
      const rowElement = (id) => (listRef.current ? listRef.current.querySelector('[data-music-row-id="' + id + '"]') : null);
      const rowDragMove = (event) => {
        const drag = rowDragRef.current;
        if (!drag) return;
        if (event.cancelable) event.preventDefault();
        const dy = event.clientY - drag.startY;
        if (Math.abs(dy) > 2) drag.dragging = true;
        drag.lastDy = dy;
        drag.el.style.transform = 'translateY(' + dy + 'px)';
        const visualCenter = drag.boxes[drag.from].top + dy + drag.boxes[drag.from].height / 2;
        let target = 0;
        drag.boxes.forEach((box, index) => {
          if (index === drag.from) return;
          if (box.top + box.height / 2 < visualCenter) target += 1;
        });
        if (target === drag.target) return;
        drag.target = target;
        drag.boxes.forEach((box, index) => {
          if (index === drag.from) return;
          const row = rowElement(box.id);
          if (!row) return;
          let offset = 0;
          if (drag.from < target && index > drag.from && index <= target) offset = -drag.pitch;
          else if (drag.from > target && index >= target && index < drag.from) offset = drag.pitch;
          row.style.transition = 'transform .16s ease';
          row.style.transform = offset ? 'translateY(' + offset + 'px)' : '';
        });
      };
      const rowDragUp = () => {
        window.removeEventListener('pointermove', rowDragMove);
        window.removeEventListener('pointerup', rowDragUp);
        window.removeEventListener('pointercancel', rowDragUp);
        const drag = rowDragRef.current;
        rowDragRef.current = null;
        if (!drag) return;
        suppressRowClickRef.current = drag.dragging;
        const moved = drag.dragging && drag.target !== drag.from;
        const visualTop = drag.boxes[drag.from].top + drag.lastDy;
        if (moved && typeof props.onReorder === 'function') {
          const ids = props.tracks.map((item) => item.id);
          const [removed] = ids.splice(drag.from, 1);
          ids.splice(drag.target, 0, removed);
          props.onReorder(ids);
        }
        window.requestAnimationFrame(() => {
          drag.boxes.forEach((box) => {
            if (box.id === drag.id) return;
            const row = rowElement(box.id);
            if (!row) return;
            row.style.transition = '';
            row.style.transform = '';
          });
          const dragged = rowElement(drag.id);
          if (!dragged) return;
          dragged.removeAttribute('data-dragging');
          dragged.style.zIndex = '';
          /* 先清掉拖拽位移再量新格子位置，否则量到的还是松手那一刻的位置 */
          dragged.style.transition = 'none';
          dragged.style.transform = '';
          const delta = moved ? visualTop - dragged.getBoundingClientRect().top : 0;
          if (moved && Math.abs(delta) > 1) {
            /* 从松手位置滑进新格子 */
            dragged.style.transform = 'translateY(' + delta + 'px)';
            void dragged.getBoundingClientRect();
            dragged.style.transition = 'transform .16s ease';
            dragged.style.transform = '';
            window.setTimeout(() => { dragged.style.transition = ''; }, 200);
            return;
          }
          dragged.style.transition = '';
          dragged.style.transform = '';
        });
      };
      const startRowDrag = (event, id) => {
        event.preventDefault();
        event.stopPropagation();
        const list = listRef.current;
        if (!list) return;
        const rows = Array.from(list.querySelectorAll('[data-music-row]'));
        const boxes = [];
        rows.forEach((el) => {
          const rowId = el.getAttribute('data-music-row-id');
          if (!rowId) return;
          const rect = el.getBoundingClientRect();
          boxes.push({ id: rowId, top: rect.top, height: rect.height });
        });
        const from = boxes.findIndex((box) => box.id === id);
        if (from < 0) return;
        const el = rows[from];
        const pitch = boxes.length > 1 ? boxes[1].top - boxes[0].top : boxes[0].height;
        rowDragRef.current = {
          id, from, target: from, boxes, pitch: pitch || boxes[0].height,
          startY: event.clientY, lastDy: 0, el, dragging: false,
        };
        el.setAttribute('data-dragging', '');
        el.style.transition = 'none';
        el.style.zIndex = '3';
        window.addEventListener('pointermove', rowDragMove);
        window.addEventListener('pointerup', rowDragUp);
        window.addEventListener('pointercancel', rowDragUp);
      };

      const node = h('div', {
        className: 'dsh-fn-music-float-anchor',
        style: pos ? { left: pos.x + 'px', top: pos.y + 'px' } : { left: '-9999px', top: '0px' },
      },
        h('div', {
          className: 'dsh-fn-music-float',
          style: { zoom: zoomFactor, maxHeight: floatMaxH + 'px' },
          role: 'dialog',
          'aria-label': '播放列表',
        },
        h('div', { className: 'dsh-fn-music-float-head', onPointerDown: startDrag },
          h('span', { className: 'dsh-fn-music-float-title' }, '播放列表 ' + props.tracks.length),
          h('div', { className: 'dsh-fn-music-float-actions' },
            h('button', {
              type: 'button', className: 'dsh-fn-music-float-btn',
              title: '添加单个音频文件（不读取歌词）', 'aria-label': '添加单个音频文件',
              onPointerDown: (event) => event.stopPropagation(), onClick: props.onImportFiles,
            }, musicIconFile(), h('span', { className: 'dsh-fn-music-float-btn-text' }, '文件')),
            h('button', {
              type: 'button', className: 'dsh-fn-music-float-btn',
              title: '添加文件夹（自动匹配同名 .lrc）', 'aria-label': '添加文件夹',
              onPointerDown: (event) => event.stopPropagation(), onClick: props.onImportDir,
            }, musicIconFolder(), h('span', { className: 'dsh-fn-music-float-btn-text' }, '文件夹')),
            h('button', {
              type: 'button', className: 'dsh-fn-music-float-btn',
              title: '关闭播放列表', 'aria-label': '关闭播放列表',
              onPointerDown: (event) => event.stopPropagation(), onClick: props.onClose,
            }, musicIconClose(), h('span', { className: 'dsh-fn-music-float-btn-text' }, '关闭'))),
          props.busy ? h('span', { className: 'dsh-fn-music-list-busy' }, props.busy) : null),
        props.tracks.length
          ? h('div', { className: 'dsh-fn-music-float-body', ref: listRef },
              props.tracks.map((item, index) => h('div', {
                key: item.id,
                className: 'dsh-fn-music-list-row',
                'data-music-row': '',
                'data-music-row-id': item.id,
                'data-active': index === props.trackIndex ? '' : undefined,
                'data-playing': index === props.trackIndex && props.playing ? '' : undefined,
                title: item.title + (item.artist ? ' — ' + item.artist : ''),
                onClick: () => {
                  /* 拖拽松手后浏览器还会补一个 click，别把它当成「播放这首」 */
                  if (suppressRowClickRef.current) { suppressRowClickRef.current = false; return; }
                  props.onSelect(index);
                },
              },
                h('span', { className: 'dsh-fn-music-list-idx' }, String(index + 1).padStart(2, '0')),
                item.hasCover
                  ? h('img', { className: 'dsh-fn-music-list-thumb', src: MUSIC_LOCAL_COVER + '?id=' + encodeURIComponent(item.id), alt: '' })
                  : h('span', { className: 'dsh-fn-music-list-thumb', 'data-empty': '' }),
                h('span', { className: 'dsh-fn-music-list-name' }, item.title),
                h('button', {
                  type: 'button',
                  className: 'dsh-fn-music-list-play',
                  title: '播放这首',
                  'aria-label': '播放这首',
                  onClick: (event) => { event.stopPropagation(); props.onSelect(index); },
                }, musicIconPlay()),
                item.hasLyric ? h('span', { className: 'dsh-fn-music-list-lrc' }, 'LRC') : null,
                h('button', {
                  type: 'button',
                  className: 'dsh-fn-music-list-del',
                  title: '从列表移除',
                  'aria-label': '从列表移除',
                  onClick: (event) => { event.stopPropagation(); props.onRemove(item.id); },
                }, '×'),
                h('div', {
                  className: 'dsh-fn-music-list-grip',
                  title: '拖动排序',
                  'aria-hidden': 'true',
                  onPointerDown: (event) => startRowDrag(event, item.id),
                  onClick: (event) => event.stopPropagation(),
                }))))
          : h('div', { className: 'dsh-fn-music-float-body' },
              h('div', { className: 'dsh-fn-music-float-note' },
                '请添加音频文件。单文件不支持歌词 lrc，但文件夹支持；导入的歌词若匹配音频则会显示标记。列表行尾的小点可以拖动排序。'))));
      return createPortal ? createPortal(node, document.body) : node;
    }

    function MusicPlayer(props) {
      /* 播放器设置（基座「播放器」根）：来源 / 歌词 / 布局 / 播放顺序。
         模式开关现在在组件标题栏上（链接 / 本地），LRC 开关还是那颗按钮。 */
      const [playerCfg, setPlayerCfg] = React.useState(readPlayerConfig);
      React.useEffect(() => {
        const refresh = () => setPlayerCfg(readPlayerConfig());
        window.addEventListener(PLAYER_EVENT, refresh);
        return () => window.removeEventListener(PLAYER_EVENT, refresh);
      }, []);
      const source = playerCfg.source === 'local' ? 'local' : 'link';
      const layout = playerLayoutOf(playerCfg.layout);
      const showLyrics = playerCfg.lyrics !== false;
      /* 防穿帮（vv 2026-12-10）：链接模式的时间轴只能按「换歌开始计时」推算（SMTC 不提供播放进度），
         监听中途接上时从 0 起算、歌其实已经播到一半 → 歌词整段错位。
         这时自动收起歌词区（不改用户设置），在 LRC 右侧提示「歌词无法同步，下一首即恢复」，
         换歌后自动恢复。guard.muted 只影响这一首的显示，playerCfg.lyrics 仍是用户的选择。 */
      const [lyricGuard, setLyricGuard] = React.useState({ muted: false, hint: false });
      const lyricGuardRef = React.useRef({ mode: 'idle', songKey: '' });
      const lyricsVisible = showLyrics && !lyricGuard.muted;
      const order = playerOrderOf(playerCfg.order);
      const playerVolume = playerCfg.volume;
      /* 定比例缩放（vv 2026-12-09）：设计尺寸 320×190（歌词开）/ 320×123（歌词关）。 */
      const box = {
        w: Math.max(140, Math.round(Number(props && props.size && props.size.w) || MUSIC_DEFAULT_SIZE.w)),
        h: Math.max(72, Math.round(Number(props && props.size && props.size.h) || MUSIC_DEFAULT_SIZE.h)),
      };
      const compactFloor = compactHeightOf(box.w);
      const cardCompact = box.h <= compactFloor + 4;
      /* 缩放基准跟「卡片实际形状」走，而不是跟歌词配置走：
         启动时卡片可能还停在紧凑高度（上一轮防穿帮收起后直接退出），
         这时如果按展开高度算比例，整块内容会先缩小一下再弹回来。 */
      const designH = cardCompact ? MUSIC_COMPACT_H : MUSIC_DEFAULT_SIZE.h;
      const scale = Math.max(0.6, Math.min(box.w / MUSIC_DEFAULT_SIZE.w, box.h / designH));
      const lineH = Math.round(MUSIC_LYRIC_LINE_H * scale * 2) / 2;
      const scaleStyle = {
        '--dsh-fn-music-s': String(Math.round(scale * 1000) / 1000),
        '--dsh-fn-music-line': lineH + 'px',
      };
      const lyricRef = React.useRef(null);
      const [link, setLink] = React.useState(null);
      const [linkError, setLinkError] = React.useState(false);
      /* ---- 本地模式状态 ---- */
      const [library, setLibrary] = React.useState({ dirs: [], tracks: [] });
      const [trackIndex, setTrackIndex] = React.useState(-1);
      const [audio, setAudio] = React.useState({ playing: false, time: 0, duration: 0 });
      const [localBusy, setLocalBusy] = React.useState('');
      const [listOpen, setListOpen] = React.useState(false);
      const [seekDrag, setSeekDrag] = React.useState(false);
      const [dragRatio, setDragRatio] = React.useState(null);
      const seekDragRef = React.useRef(false);
      const dragRatioRef = React.useRef(null);
      const lastSeekAt = React.useRef(0);
      const seekTargetRef = React.useRef(null);
      const seekTimerRef = React.useRef(0);
      const blobUrlRef = React.useRef({ trackId: '', url: '' });
      const blobSwapBusy = React.useRef(false);
      const blobUpgradeRef = React.useRef('');
      const trackIdRef = React.useRef('');
      const progressBarRef = React.useRef(null);
      /* 本地音量（vv 2026-12-09 收尾项）：做在组件里，不进设置树。
         点控制行的喇叭按钮展开一条音量条，拖动实时改 <audio>.volume，松手才落盘。 */
      const [volOpen, setVolOpen] = React.useState(false);
      const [volPreview, setVolPreview] = React.useState(null);
      const volDragRef = React.useRef(false);
      const volumeBarRef = React.useRef(null);
      const [localLyric, setLocalLyric] = React.useState({ id: '', lines: [], status: 'idle' });
      const audioRef = React.useRef(null);
      const fileInputRef = React.useRef(null);
      const wantPlay = React.useRef(false);
      const playRef = React.useRef({ tracks: [], index: -1, order: 'loop' });
      const localTrack = trackIndex >= 0 ? (library.tracks[trackIndex] || null) : null;
      playRef.current = { tracks: library.tracks, index: trackIndex, order: order.id };
      /* 歌词区开 / 关时的卡片高度：关歌词时量一下现在的高度，记下展开态高度后
         按「同一缩放比下的紧凑高度 123 × s」收短；开歌词时把记下的高度还回去
         （没有记录就保留当前宽度、把高度补回设计值）。防穿帮收起歌词也走这里。
         ⚠️ 收起必须幂等：防穿帮在每次启动时都会触发一次，如果每次都按「当前高度 × 比例」
         再缩一次，卡片会越缩越矮（2026-12-10 第43棒 vv 报的「大小和比例全都不对」）。 */
      const applyLyricsHeight = (next) => {
        try {
          const host = typeof document !== 'undefined' ? document.querySelector('[data-widget-id="' + MUSIC_WIDGET_ID + '"]') : null;
          if (host) {
            const outer = host.getBoundingClientRect();
            const bases = readStore(MUSIC_BASE_SIZE_KEY, {}) || {};
            if (next) {
              const base = bases[MUSIC_SIZE_MODE];
              if (base && Number.isFinite(base.w) && Number.isFinite(base.h)) {
                writeMusicSize(base);
                delete bases[MUSIC_SIZE_MODE];
                writeStore(MUSIC_BASE_SIZE_KEY, bases);
              } else {
                /* 没有记录（例如开机时歌词就是关的）：保留用户当前宽度，只把高度补回设计值，
                   不再一律写回 320×190 —— 那正是「调完大小一开关 LRC 就复位」的根因。 */
                const stored = readMusicSizeStore().modes[MUSIC_SIZE_MODE];
                const keepW = stored && Number.isFinite(stored.w) ? stored.w : Math.round(outer.width);
                writeMusicSize({ w: keepW, h: Math.max(MUSIC_DEFAULT_SIZE.h, Math.round(outer.height)) });
              }
            } else {
              const oldW = Math.round(outer.width);
              const oldH = Math.round(outer.height);
              const compact = compactHeightOf(oldW);
              if (oldH <= compact + 4) {
                /* 已经是收起态：只在展开态记录缺失 / 坏掉时补一条，绝不再缩。 */
                const base = bases[MUSIC_SIZE_MODE];
                if (!base || !Number.isFinite(base.h) || base.h <= compact + 4) {
                  bases[MUSIC_SIZE_MODE] = { w: oldW, h: expandedHeightOf(oldW) };
                  writeStore(MUSIC_BASE_SIZE_KEY, bases);
                }
                return;
              }
              /* 展开态尺寸以已保存的尺寸为准（歌词显示时它就是展开高度），
                 别用 getBoundingClientRect 量：过渡动画进行中量到的是中间值。 */
              const stored = readMusicSizeStore().modes[MUSIC_SIZE_MODE];
              const base = stored && Number.isFinite(stored.w) && Number.isFinite(stored.h) && stored.h > compact + 4
                ? { w: Math.round(stored.w), h: Math.round(stored.h) }
                : { w: oldW, h: oldH };
              bases[MUSIC_SIZE_MODE] = base;
              writeStore(MUSIC_BASE_SIZE_KEY, bases);
              writeMusicSize({
                w: base.w,
                h: compact,
              });
            }
          }
        } catch (error) { /* 尺寸调整失败也要能正常开关歌词 */ }
      };
      /* 尺寸自愈（一次性）：第43棒之前那版防穿帮可能把卡片重复缩小过，
         开机时把「明显低于紧凑高度」的尺寸抬回正常高度（歌词开着就回到展开态、
         关着就回到紧凑态），坏掉的展开态基线直接丢掉。 */
      React.useEffect(() => {
        try {
          const healKey = 'dsh-exv-fn-widget-music-heal.v1';
          if (readStore(healKey, false)) return;
          const stored = readMusicSizeStore().modes[MUSIC_SIZE_MODE];
          const bases = readStore(MUSIC_BASE_SIZE_KEY, {}) || {};
          const base = bases[MUSIC_SIZE_MODE];
          if (stored && Number.isFinite(stored.w) && Number.isFinite(stored.h)) {
            const w = Math.max(200, Math.min(720, Math.round(stored.w)));
            const compact = compactHeightOf(w);
            const baseSane = base && Number.isFinite(base.h) && base.h > compact + 4;
            if (stored.h < compact - 4 || w !== Math.round(stored.w)) {
              writeMusicSize({ w, h: showLyrics ? expandedHeightOf(w) : compact });
            }
            if (base && !baseSane) {
              delete bases[MUSIC_SIZE_MODE];
              writeStore(MUSIC_BASE_SIZE_KEY, bases);
            }
          }
          writeStore(healKey, true);
        } catch (error) { /* ignore */ }
      }, []);
      const toggleLyrics = () => {
        /* 防穿帮收起的歌词：点一下 = 这一首强行打开（提示留到下一首），不动用户设置。 */
        if (lyricGuard.muted) {
          lyricGuardRef.current = { mode: 'dismissed', songKey: lyricGuardRef.current.songKey };
          setLyricGuard({ muted: false, hint: true });
          applyLyricsHeight(true);
          return;
        }
        const next = !showLyrics;
        /* 用户手动开歌词：这一首不再自动收（错位由提示说明），下一首回到正常判断。 */
        if (next) {
          lyricGuardRef.current = { mode: 'dismissed', songKey: lyricGuardRef.current.songKey };
          setLyricGuard({ muted: false, hint: false });
        }
        applyLyricsHeight(next);
        writePlayerConfig({ lyrics: next });
      };

      React.useEffect(() => {
        if (source !== 'link') return undefined;
        let alive = true;
        const load = () => {
          fetch(MUSIC_STATE_ROUTE, { credentials: 'same-origin', cache: 'no-store' })
            .then((response) => response.json())
            .then((data) => {
              if (!alive) return;
              setLink(data || {});
              setLinkError(false);
            })
            .catch(() => { if (alive) setLinkError(true); });
        };
        load();
        const timer = window.setInterval(load, MUSIC_POLL_MS);
        return () => {
          alive = false;
          window.clearInterval(timer);
        };
      }, [source]);

      const action = (name) => {
        try {
          fetch(MUSIC_ACTION_ROUTE, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: name }),
          }).catch(() => {});
        } catch (error) { /* ignore */ }
      };

      /* ---- 本地模式：库（宿主扫描 / 登记 / 持久化）+ <audio> 播放 ----
         切模式时两边互斥：进本地就暂停链接（宿主 action），回链接就暂停 audio。 */
      const applyLibrary = (data) => {
        if (!data || !data.ok) return false;
        const tracks = data.tracks || [];
        setLibrary({ dirs: data.dirs || [], tracks });
        /* 按曲目 id 重定位当前选中项：重排 / 删歌 / 补歌之后，正在播的那首不能被换掉 */
        setTrackIndex((previous) => {
          const current = library.tracks[previous];
          const currentId = current ? current.id : '';
          if (currentId) {
            const at = tracks.findIndex((item) => item.id === currentId);
            if (at >= 0) return at;
          }
          return tracks.length ? Math.min(Math.max(previous, 0), tracks.length - 1) : -1;
        });
        return true;
      };
      const loadLibrary = () => fetch(MUSIC_LOCAL_LIB, { credentials: 'same-origin', cache: 'no-store' })
        .then((response) => response.json())
        .then((data) => { applyLibrary(data); })
        .catch(() => {});
      React.useEffect(() => {
        if (source !== 'local') return undefined;
        loadLibrary();
        return undefined;
      }, [source]);

      /* 库到手后给一个默认选中项（不自动播，等用户点一下或切模式前就在播） */
      React.useEffect(() => {
        if (source !== 'local') return;
        if (!library.tracks.length) {
          if (trackIndex !== -1) setTrackIndex(-1);
          return;
        }
        if (trackIndex < 0 || trackIndex >= library.tracks.length) setTrackIndex(0);
      }, [source, library, trackIndex]);

      const pickNext = (step) => {
        const now = playRef.current;
        if (!now.tracks.length) return -1;
        if (now.order === 'shuffle' && step === 1) {
          if (now.tracks.length === 1) return 0;
          let next = now.index;
          while (next === now.index) next = Math.floor(Math.random() * now.tracks.length);
          return next;
        }
        return (now.index + step + now.tracks.length) % now.tracks.length;
      };
      const selectTrack = (index, autoplay) => {
        if (index < 0) return;
        wantPlay.current = Boolean(autoplay);
        if (index === trackIndex) {
          /* 点的是当前这首：没有换 src 的副作用，直接开播 / 从头放 */
          const el = audioRef.current;
          if (el && autoplay && el.paused) {
            const started = el.play();
            if (started && typeof started.catch === 'function') started.catch(() => {});
          }
          return;
        }
        setTrackIndex(index);
      };

      /* 换歌：先设 HTTP 流让声音立刻出来，同时后台把整首拉成 blob 再换上去。
         vv 2026-12-09 定稿：本地音频一律走 blob URL —— blob 天生可 seek，
         不再依赖 Chromium 是否把 HTTP 流标记为可 seek（真机上出现过 seekable=[[0,0]]）。 */
      const trackId = localTrack ? localTrack.id : '';
      React.useEffect(() => {
        const el = audioRef.current;
        if (!el || source !== 'local' || !trackId) return;
        trackIdRef.current = trackId;
        /* 同一首不要重设 src：切回本地模式时位置 / 播放态都要原样保留（否则会从 0 重播） */
        if (blobUrlRef.current.trackId === trackId) return;
        const wanted = MUSIC_LOCAL_STREAM + '?id=' + encodeURIComponent(trackId);
        if ((el.getAttribute('src') || '') !== wanted) {
          revokeBlobUrl();
          seekTargetRef.current = null;
          if (seekTimerRef.current) { window.clearTimeout(seekTimerRef.current); seekTimerRef.current = 0; }
          el.src = wanted;
          setAudio({ playing: false, time: 0, duration: 0 });
          if (wantPlay.current) {
            const started = el.play();
            if (started && typeof started.catch === 'function') started.catch(() => {});
          }
        }
        /* 后台升级成 blob（失败就继续用流，拖拽时还有一层兜底再试） */
        const meta = (library.tracks || []).find((item) => item.id === trackId) || { id: trackId, name: '' };
        upgradeToBlob(meta, trackId);
      }, [source, trackId]);

      /* audio 事件：时间 / 时长 / 播放态 / 播完按顺序走下一首 */
      React.useEffect(() => {
        const el = audioRef.current;
        if (!el || source !== 'local') return undefined;
        /* seek 还没落位时（pending），忽略带着旧位置来的 timeupdate，界面继续钉在目标上；
           一旦媒体真的到了目标附近就清掉 pending，之后恢复常规同步。 */
        const syncTime = () => {
          const current = el.currentTime || 0;
          const pending = seekTargetRef.current;
          if (pending) {
            if (Math.abs(current - pending.time) > 0.8) return;
            seekTargetRef.current = null;
            if (seekTimerRef.current) { window.clearTimeout(seekTimerRef.current); seekTimerRef.current = 0; }
          }
          setAudio((prev) => Object.assign({}, prev, { time: current }));
        };
        const syncMeta = () => setAudio((prev) => Object.assign({}, prev, { duration: el.duration && Number.isFinite(el.duration) ? el.duration : 0 }));
        const onPlay = () => setAudio((prev) => Object.assign({}, prev, { playing: true }));
        const onPause = () => setAudio((prev) => Object.assign({}, prev, { playing: false }));
        const onEnded = () => {
          const now = playRef.current;
          if (now.order === 'one') {
            el.currentTime = 0;
            const again = el.play();
            if (again && typeof again.catch === 'function') again.catch(() => {});
            return;
          }
          const next = pickNext(1);
          if (next >= 0) selectTrack(next, true);
        };
        /* 数据到位时把尚未落位的 seek 目标补上：拖到还没缓冲的位置时，
           第一次写 currentTime 会被钳回 0，等 canplay / loadeddata 后要重写一次。 */
        const onData = () => {
          const pending = seekTargetRef.current;
          if (pending) { try { el.currentTime = pending.time; } catch (error) { /* ignore */ } }
        };
        el.addEventListener('timeupdate', syncTime);
        el.addEventListener('canplay', onData);
        el.addEventListener('loadeddata', onData);
        el.addEventListener('loadedmetadata', syncMeta);
        el.addEventListener('durationchange', syncMeta);
        el.addEventListener('play', onPlay);
        el.addEventListener('pause', onPause);
        el.addEventListener('ended', onEnded);
        return () => {
          el.removeEventListener('timeupdate', syncTime);
          el.removeEventListener('canplay', onData);
          el.removeEventListener('loadeddata', onData);
          el.removeEventListener('loadedmetadata', syncMeta);
          el.removeEventListener('durationchange', syncMeta);
          el.removeEventListener('play', onPlay);
          el.removeEventListener('pause', onPause);
          el.removeEventListener('ended', onEnded);
        };
      }, [source]);

      /* 音量：本地模式生效（链接模式由网易云自己管）；元素常驻，切模式 / 换歌都保住。 */
      React.useEffect(() => {
        const el = audioRef.current;
        if (!el) return;
        try { el.volume = clampPlayerVolume(playerVolume); } catch (error) { /* ignore */ }
      }, [playerVolume]);

      /* 2026-12-09 vv 定稿：取消所有自动暂停，把播放控制权完全交还使用者 ——
         本地 <audio> 与网易云（SMTC）互不代管：切模式不暂停、一边开始播放也不暂停另一边；
         本地这边只操作自己的 audio 元素，绝不走 action('toggle') 那套 SMTC 入口。 */
      const switchSource = (next) => {
        if (next === source) return;
        writePlayerConfig({ source: next });
        setListOpen(false);
        /* 切回链接模式先清掉上一轮的链接状态，等新一轮轮询：
           防穿帮守卫要靠新数据里的 positionExact 判断，旧数据会带偏。 */
        if (next === 'link') setLink(null);
      };

      const toggleLocalPlay = () => {
        const el = audioRef.current;
        if (!el || !localTrack) return;
        if (el.paused) {
          wantPlay.current = true;
          const started = el.play();
          if (started && typeof started.catch === 'function') started.catch(() => {});
        } else {
          wantPlay.current = false;
          el.pause();
        }
      };

      /* vv 真机诊断（2026-12-09）：Electron 里 <audio> 拖拽时只有 readyState=1、seekable=[[0,0]]，
         写 currentTime 会被钳回 0。若 HTTP 流始终不可 seek，就整首 fetch 成 blob URL 再换上去 ——
         blob 天生可 seek，换完把目标位置补上、保持播放态。只在这条兜底路上多花一次本地读取。 */
      const revokeBlobUrl = () => {
        const previous = blobUrlRef.current;
        if (previous.url) { try { URL.revokeObjectURL(previous.url); } catch (error) { /* ignore */ } }
        blobUrlRef.current = { trackId: '', url: '' };
      };
      /* 主路径：声音先由 HTTP 流出来，后台整首 fetch 成 blob 后无缝换上去（保位置、保播放态）。 */
      const upgradeToBlob = async (trackArg, expectedTrackId) => {
        const el = audioRef.current;
        if (!el || !trackArg || !expectedTrackId) return false;
        if (blobUrlRef.current.trackId === expectedTrackId) return true;
        if (blobUpgradeRef.current === expectedTrackId) return false;
        blobUpgradeRef.current = expectedTrackId;
        try {
          const response = await fetch(MUSIC_LOCAL_STREAM + '?id=' + encodeURIComponent(expectedTrackId), { credentials: 'same-origin', cache: 'no-store' });
          if (!response.ok) return false;
          const bytes = await response.arrayBuffer();
          if (trackIdRef.current !== expectedTrackId) return false; /* 已经换歌，丢弃 */
          const url = URL.createObjectURL(new Blob([bytes], { type: musicMimeOf(trackArg.name) }));
          const wasPlaying = !el.paused;
          const pending = seekTargetRef.current;
          let at = pending ? pending.time : (el.currentTime || 0);
          revokeBlobUrl();
          blobUrlRef.current = { trackId: expectedTrackId, url };
          el.src = url;
          await new Promise((resolve) => {
            if (el.readyState >= 1) { resolve(); return; }
            let done = false;
            const finish = () => { if (done) return; done = true; el.removeEventListener('loadedmetadata', finish); resolve(); };
            el.addEventListener('loadedmetadata', finish);
            window.setTimeout(finish, 2500);
          });
          const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
          if (total && at > total - 0.2) at = 0;
          try { el.currentTime = at; } catch (error) { /* ignore */ }
          setAudio((prev) => Object.assign({}, prev, { duration: total || prev.duration, time: el.currentTime || 0 }));
          if (wasPlaying) {
            const started = el.play();
            if (started && typeof started.catch === 'function') started.catch(() => {});
          }
          return true;
        } catch (error) {
          return false;
        } finally {
          if (blobUpgradeRef.current === expectedTrackId) blobUpgradeRef.current = '';
        }
      };
      const swapToBlobUrl = async (trackArg, target, wasPlaying) => {
        const el = audioRef.current;
        if (!el || !trackArg || !trackArg.id) return false;
        if (blobUrlRef.current.trackId === trackArg.id) return true;
        try {
          const response = await fetch(MUSIC_LOCAL_STREAM + '?id=' + encodeURIComponent(trackArg.id), { credentials: 'same-origin', cache: 'no-store' });
          if (!response.ok) return false;
          const bytes = await response.arrayBuffer();
          const url = URL.createObjectURL(new Blob([bytes], { type: musicMimeOf(trackArg.name) }));
          revokeBlobUrl();
          blobUrlRef.current = { trackId: trackArg.id, url };
          el.src = url;
          await new Promise((resolve) => {
            if (el.readyState >= 1) { resolve(); return; }
            let done = false;
            const finish = () => { if (done) return; done = true; el.removeEventListener('loadedmetadata', finish); resolve(); };
            el.addEventListener('loadedmetadata', finish);
            window.setTimeout(finish, 2500);
          });
          const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : target;
          const limit = Math.max(0, total - 0.15);
          try { el.currentTime = Math.max(0, Math.min(limit, target)); } catch (error) { /* ignore */ }
          setAudio((prev) => Object.assign({}, prev, { duration: total, time: el.currentTime || 0 }));
          if (wasPlaying) {
            const started = el.play();
            if (started && typeof started.catch === 'function') started.catch(() => {});
          }
          return true;
        } catch (error) {
          return false;
        }
      };

      React.useEffect(() => () => revokeBlobUrl(), []);

      /* 进度条拖拽：按下先 seek 一次，按住时界面按指针比例画（不跟 audio.time 抢）；
         live seek 限频 80ms，松手用「最后一次拖到的比例」补一次 —— 不用 pointerup 坐标，
         避免松手坐标异常时把进度条打到 0 或末尾。只作用于本地模式。 */
      const ratioAtX = (clientX) => {
        const bar = progressBarRef.current;
        if (!bar) return null;
        const rect = bar.getBoundingClientRect();
        if (!rect.width) return null;
        return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      };
      /* 真机诊断（vv 2026-12-09）：拖拽时 <audio> 还停在 readyState=1、seekable=[[0,0]]，
         说明 Chromium 只把 metadata 拉下来了，整个流尚未被标记为可 seek，
         这时写 currentTime 会被钳回 0（表现就是「拖完松手回到开头」）。
         seekable 为空且没数据时把 preload 提到 auto 并 load() 催一次真实数据。 */
      const seekableNow = (el) => {
        try { return el.seekable.length > 0 && el.seekable.end(el.seekable.length - 1) > 0; } catch (error) { return false; }
      };
      const ensureMediaData = () => {
        const el = audioRef.current;
        if (!el) return false;
        if (seekableNow(el)) return true;
        if (blobUrlRef.current.trackId) return false; /* blob 已接管，等它自己加载 */
        if (el.readyState < 2 && el.networkState !== 2) {
          try { el.preload = 'auto'; el.load(); } catch (error) { /* ignore */ }
        }
        return false;
      };
      /* seek 目标一律用 <audio> 自己的时长 / 可 seek 范围：React state 里的 duration 可能因为
         metadata 未到或被重置而是 0，那会让 seek 静默失效（表现就是松手弹回开头）。 */
      const mediaDuration = () => {
        const el = audioRef.current;
        if (!el) return 0;
        if (Number.isFinite(el.duration) && el.duration > 0) return el.duration;
        try {
          const ranges = el.seekable;
          if (ranges && ranges.length) {
            const end = ranges.end(ranges.length - 1);
            if (Number.isFinite(end) && end > 0) return end;
          }
        } catch (error) { /* ignore */ }
        return Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      };
      /* 把目标位置钉住 + 反复确认 / 重试：seek 是异步的，数据没到时会先被钳回 0；
         数据一到（canplay）就把目标补上，界面在确认前一直钉在目标上、不跳回开头。 */
      const watchSeek = (target, tries) => {
        seekTargetRef.current = target;
        if (seekTimerRef.current) window.clearTimeout(seekTimerRef.current);
        seekTimerRef.current = window.setTimeout(() => {
          const el = audioRef.current;
          if (!el || !seekTargetRef.current) return;
          ensureMediaData();
          if (Math.abs((el.currentTime || 0) - target) > 0.8 && tries < 8) {
            try { el.currentTime = target; } catch (error) { /* ignore */ }
            watchSeek(target, tries + 1);
            return;
          }
          seekTargetRef.current = null;
          seekTimerRef.current = 0;
          setAudio((prev) => Object.assign({}, prev, { time: el.currentTime || 0 }));
        }, 350);
      };
      const applySeek = (ratio) => {
        const el = audioRef.current;
        if (!el) return;
        const duration = mediaDuration();
        if (!duration) return;
        const dataReady = ensureMediaData();
        /* 不 seek 到绝对末尾：贴着末尾会直接触发 ended → 自动下一首（单曲循环时看起来就是「回到开头」） */
        const limit = Math.max(0, duration - 0.15);
        const time = Math.max(0, Math.min(limit, ratio * duration));
        const seekableReady = seekableNow(el);
        try { el.currentTime = time; } catch (error) { /* ignore */ }
        setAudio((prev) => Object.assign({}, prev, { time: el.currentTime || 0 }));
        watchSeek(time, 0);
        /* HTTP 流不可 seek（真机 seekable=[[0,0]]）→ 整首 fetch 成 blob 换上去再补位置；
           换的过程中界面继续钉在目标上，不会先跳回开头。 */
        const needBlob = !seekableReady && localTrack && blobUrlRef.current.trackId !== localTrack.id;
        if (needBlob && !blobSwapBusy.current) {
          blobSwapBusy.current = true;
          const wasPlaying = !el.paused;
          swapToBlobUrl(localTrack, time, wasPlaying).finally(() => { blobSwapBusy.current = false; });
        }
        /* 排障口子：drag 后行为若还不正常，让 vv 在控制台跑一句
           JSON.stringify(window.__DSH_EXV_FN_MUSIC_DIAG__) 就能看到这次 seek 的现场。 */
        try {
          const seekable = [];
          for (let i = 0; i < el.seekable.length; i += 1) seekable.push([el.seekable.start(i), el.seekable.end(i)]);
          window.__DSH_EXV_FN_MUSIC_DIAG__ = {
            build: BUILD, ratio, target: time, elementDuration: el.duration, stateDuration: audio.duration,
            seekable, currentTimeAfter: el.currentTime, readyState: el.readyState, networkState: el.networkState,
            preload: el.preload, seekableAtSeek: seekableReady, dataReady, blob: blobUrlRef.current.trackId,
          };
        } catch (error) { /* ignore */ }
      };
      const dragTo = (clientX, force) => {
        const ratio = ratioAtX(clientX);
        if (ratio === null) return;
        dragRatioRef.current = ratio;
        setDragRatio(ratio);
        if (!force) {
          const now = Date.now();
          if (now - lastSeekAt.current < 80) return;
          lastSeekAt.current = now;
        }
        applySeek(ratio);
      };
      const endSeek = (event, seek) => {
        if (!seekDragRef.current) return;
        const ratio = dragRatioRef.current;
        seekDragRef.current = false;
        dragRatioRef.current = null;
        setSeekDrag(false);
        setDragRatio(null);
        try { if (event && event.currentTarget) event.currentTarget.releasePointerCapture(event.pointerId); } catch (error) { /* ignore */ }
        if (seek && ratio !== null) applySeek(ratio);
      };

      /* 文件夹导入：桌面端有 __DSH_DIRECTORY_PICKER__（原生目录对话框，回绝对路径）
         文件导入：<input type=file> + __DSH_HOST_PATHS__.pathFor(file) 拿真实路径。
         网页模式下这两座桥都没有 → 明确提示，不做假支持。 */
      const pickDirectory = async () => {
        const bridge = typeof window !== 'undefined' ? window.__DSH_DIRECTORY_PICKER__ : null;
        if (!bridge || typeof bridge.pick !== 'function') {
          setLocalBusy('当前环境不支持文件夹导入（需要桌面版 DSH）');
          return;
        }
        setLocalBusy('选择文件夹…');
        let dir = null;
        try { dir = await bridge.pick(); } catch (error) { dir = null; }
        if (!dir) { setLocalBusy(''); return; }
        setLocalBusy('正在扫描音频…');
        try {
          const response = await fetch(MUSIC_LOCAL_SCAN, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ dir }),
          });
          const data = await response.json();
          if (!applyLibrary(data)) setLocalBusy('扫描失败');
          else setLocalBusy('');
        } catch (error) {
          setLocalBusy('扫描失败');
        }
      };
      const importFiles = async (fileList) => {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        const bridge = typeof window !== 'undefined' ? window.__DSH_HOST_PATHS__ : null;
        const pathFor = bridge && typeof bridge.pathFor === 'function' ? bridge.pathFor : null;
        if (!pathFor) {
          setLocalBusy('拿不到文件路径（需要桌面版 DSH）');
          return;
        }
        const paths = [];
        files.forEach((file) => {
          try {
            const full = pathFor(file);
            if (full) paths.push(full);
          } catch (error) { /* ignore */ }
        });
        if (!paths.length) { setLocalBusy('拿不到文件路径'); return; }
        setLocalBusy('正在导入…');
        try {
          const response = await fetch(MUSIC_LOCAL_ADD, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ paths }),
          });
          const data = await response.json();
          if (!applyLibrary(data)) setLocalBusy('导入失败');
          else setLocalBusy('');
        } catch (error) {
          setLocalBusy('导入失败');
        }
      };
      const removeTrack = async (id) => {
        try {
          const response = await fetch(MUSIC_LOCAL_REMOVE, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id }),
          });
          applyLibrary(await response.json());
        } catch (error) { /* ignore */ }
      };
      /* 播放列表拖拽排序：先本地换序（松手立刻看到结果），再把顺序落进宿主 music.json */
      const reorderTracks = async (ids) => {
        if (!Array.isArray(ids) || !ids.length) return;
        const currentId = localTrack ? localTrack.id : '';
        setLibrary((previous) => {
          const byId = new Map(previous.tracks.map((item) => [item.id, item]));
          const tracks = ids.map((id) => byId.get(id)).filter(Boolean);
          if (tracks.length !== previous.tracks.length) return previous;
          return { dirs: previous.dirs, tracks };
        });
        if (currentId) {
          const at = ids.indexOf(currentId);
          if (at >= 0) setTrackIndex(at);
        }
        try {
          const response = await fetch(MUSIC_LOCAL_ORDER, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ids }),
          });
          const data = await response.json();
          if (data && data.ok) {
            const tracks = data.tracks || [];
            setLibrary({ dirs: data.dirs || [], tracks });
            const at = currentId ? tracks.findIndex((item) => item.id === currentId) : -1;
            if (at >= 0) setTrackIndex(at);
          }
        } catch (error) { /* ignore */ }
      };

      /* 本地歌词：优先同目录同名 .lrc；没有就用「歌手 + 歌名」去网易云搜索补一份
         （vv 2026-12-10：模仿链接模式自动补全歌词）。结果按曲目 id 缓存在组件里，
         同一个文件切来切去不会反复请求。 */
      const localLyricCache = React.useRef(new Map());
      React.useEffect(() => {
        if (source !== 'local' || !lyricsVisible) return undefined;
        if (!localTrack) {
          setLocalLyric({ id: '', lines: [], status: 'idle' });
          return undefined;
        }
        const trackId = localTrack.id;
        const cached = localLyricCache.current.get(trackId);
        if (cached) {
          setLocalLyric(cached);
          return undefined;
        }
        let alive = true;
        setLocalLyric({ id: trackId, lines: [], status: 'loading' });
        const url = localTrack.hasLyric
          ? MUSIC_LOCAL_LRC + '?id=' + encodeURIComponent(trackId)
          : (localTrack.title
              ? MUSIC_LYRIC_ROUTE + '?title=' + encodeURIComponent(localTrack.title) + '&artist=' + encodeURIComponent(localTrack.artist || '')
              : '');
        if (!url) {
          setLocalLyric({ id: trackId, lines: [], status: 'empty' });
          return undefined;
        }
        fetch(url, { credentials: 'same-origin', cache: 'no-store' })
          .then((response) => response.json())
          .then((data) => {
            if (!alive) return;
            const lines = data && Array.isArray(data.lines)
              ? data.lines
                  .filter((line) => Array.isArray(line) && Number.isFinite(Number(line[0])) && typeof line[1] === 'string')
                  .map((line) => ({ t: Number(line[0]), text: line[1] }))
              : [];
            const entry = { id: trackId, lines, status: lines.length ? 'ready' : 'empty' };
            if (localLyricCache.current.size > MUSIC_LYRIC_CACHE) {
              const oldest = localLyricCache.current.keys().next().value;
              if (oldest !== undefined) localLyricCache.current.delete(oldest);
            }
            localLyricCache.current.set(trackId, entry);
            setLocalLyric(entry);
          })
          .catch(() => { if (alive) setLocalLyric({ id: trackId, lines: [], status: 'error' }); });
        return () => { alive = false; };
      }, [source, lyricsVisible, localTrack ? localTrack.id : '']);

      const plateClass = 'dsh-fn-music dsh-clock-plate';

      const connected = Boolean(link && link.ok && link.connected);
      const playing = Boolean(link && link.playing);
      const songId = connected && link && link.songId ? String(link.songId) : '';
      const title = connected ? (link.title || '未知曲目') : '未连接';
      const artist = connected ? (link.artist || '') : (linkError ? '宿主路由不可用' : '网易云未运行 / 未开启 SMTC');
      const controls = link || {};

      /* ---- 歌词：每首歌只拉一次（宿主按 id 缓存，客户端再缓存一层），
              滚动用「宿主 position + 本地墙钟」算，暂停时停在原行 ---- */
      const lyricCache = React.useRef(new Map());
      const [lyric, setLyric] = React.useState({ id: '', lines: [], status: 'idle' });
      React.useEffect(() => {
        if (source !== 'link' || !lyricsVisible) return undefined;
        if (!songId) {
          setLyric((previous) => (previous.id ? { id: '', lines: [], status: 'idle' } : previous));
          return undefined;
        }
        const cached = lyricCache.current.get(songId);
        if (cached) {
          setLyric(cached);
          return undefined;
        }
        let alive = true;
        setLyric({ id: songId, lines: [], status: 'loading' });
        fetch(MUSIC_LYRIC_ROUTE + '?id=' + encodeURIComponent(songId), { credentials: 'same-origin', cache: 'no-store' })
          .then((response) => response.json())
          .then((data) => {
            if (!alive) return;
            const lines = data && Array.isArray(data.lines)
              ? data.lines
                  .filter((line) => Array.isArray(line) && Number.isFinite(Number(line[0])) && typeof line[1] === 'string')
                  .map((line) => ({ t: Number(line[0]), text: line[1] }))
              : [];
            const entry = { id: songId, lines, status: lines.length ? 'ready' : 'empty' };
            lyricCache.current.set(songId, entry);
            if (lyricCache.current.size > MUSIC_LYRIC_CACHE) {
              const oldest = lyricCache.current.keys().next().value;
              if (oldest !== undefined) lyricCache.current.delete(oldest);
            }
            setLyric(entry);
          })
          .catch(() => { if (alive) setLyric({ id: songId, lines: [], status: 'error' }); });
        return () => { alive = false; };
      }, [songId, lyricsVisible]);

      /* 墙钟：每次轮询用宿主 position 对齐一次；两次轮询之间自己 200ms 走一格，
         这样换行不用等 500ms 的那一帧。 */
      const clockRef = React.useRef({ pos: 0, at: 0, playing: false });
      const [lyricIndex, setLyricIndex] = React.useState(-1);
      const [linkPos, setLinkPos] = React.useState(0);
      const linkPosition = link ? link.position : 0;
      const linkPlaying = link ? link.playing : false;
      React.useEffect(() => {
        clockRef.current = {
          pos: Math.max(0, Number(linkPosition) || 0),
          at: Date.now(),
          playing: Boolean(linkPlaying),
        };
      }, [linkPosition, linkPlaying, songId]);
      React.useEffect(() => {
        const lines = lyric.lines;
        const compute = () => {
          const clock = clockRef.current;
          const pos = clock.pos + (clock.playing && clock.at ? (Date.now() - clock.at) / 1000 : 0);
          setLinkPos(pos);
          if (!lines.length) {
            setLyricIndex(-1);
            return;
          }
          let index = -1;
          for (let i = 0; i < lines.length; i += 1) {
            if (lines[i].t > pos + MUSIC_LYRIC_LEAD) break;
            index = i;
          }
          setLyricIndex(index);
        };
        compute();
        const timer = window.setInterval(compute, 200);
        return () => window.clearInterval(timer);
      }, [lyric]);

      /* ---- 防穿帮：链接歌词同步守卫 ------------------------------------------
         宿主给的 positionExact=false 表示时间轴是「中途接上」起来的（worker 刚起、
         刚切回链接模式、worker 重启），这时从 0 起算歌其实已经播到一半，歌词必错位。
         口径（vv 2026-12-10）：自动收起歌词 + LRC 右侧小字「歌词无法同步，下一首即恢复」，
         换歌后自动恢复；用户手动点 LRC 可以这一首强行看，提示留到下一首。 */
      const linkSongKey = connected ? (title || '') + '|' + (artist || '') : '';
      const linkPositionExact = link && typeof link.positionExact === 'boolean' ? link.positionExact : null;
      React.useEffect(() => {
        const guard = lyricGuardRef.current;
        const restore = () => {
          setLyricGuard({ muted: false, hint: false });
          applyLyricsHeight(true);
        };
        if (source !== 'link') {
          /* 离开链接模式：收起守卫、恢复歌词区（本地模式的歌词是准的），
             提示也一并清掉，免得下次回链接模式时留一句过期的警告。 */
          if (guard.mode === 'guarded') restore();
          else if (lyricGuard.hint) setLyricGuard({ muted: false, hint: false });
          guard.mode = 'idle';
          guard.songKey = '';
          return;
        }
        if (!connected || !linkSongKey) {
          if (guard.mode !== 'guarded') {
            guard.mode = 'idle';
            guard.songKey = '';
          }
          return;
        }
        if (guard.songKey !== linkSongKey) {
          guard.songKey = linkSongKey;
          if (guard.mode === 'guarded') {
            /* 换歌了：把歌词自动打开（「下一首即恢复」）。 */
            restore();
            guard.mode = 'idle';
            return;
          }
          if (guard.mode === 'dismissed') setLyricGuard({ muted: false, hint: false });
          guard.mode = 'idle';
        }
        /* 宿主没给这个字段（旧宿主）时按「可信」处理，别在没证据时乱收歌词。 */
        const exact = linkPositionExact !== false;
        if (exact === false && guard.mode === 'idle' && showLyrics) {
          guard.mode = 'guarded';
          setLyricGuard({ muted: true, hint: true });
          applyLyricsHeight(false);
        } else if (exact && guard.mode === 'guarded') {
          guard.mode = 'idle';
          restore();
        }
      }, [source, connected, linkSongKey, showLyrics, linkPositionExact]);

      /* ---- 两种来源共用的头部 / 主体 / 控制行 ----
         链接模式：LRC + 三个控制按钮；本地模式：多一颗播放列表、一颗播放顺序。
         进度条两边都有：本地可拖，链接只显示（位置由网易云控制）。 */
      const isLocal = source === 'local';
      const linkCover = connected && link ? link.cover : null;
      const coverSrc = isLocal
        ? (localTrack && localTrack.hasCover ? MUSIC_LOCAL_COVER + '?id=' + encodeURIComponent(localTrack.id) : null)
        : linkCover;
      const metaTitle = isLocal ? (localTrack ? localTrack.title : '播放列表为空') : title;
      const metaArtist = isLocal
        ? (localTrack ? (localTrack.artist || '') : '请在播放列表窗口添加歌曲')
        : artist;
      const canPrev = isLocal ? library.tracks.length > 1 : Boolean(connected && controls.canPrevious);
      const canToggle = isLocal ? Boolean(localTrack) : Boolean(connected && controls.canToggle);
      const canNext = isLocal ? library.tracks.length > 1 : Boolean(connected && controls.canNext);
      const isPlaying = isLocal ? audio.playing : playing;
      const durationSec = isLocal
        ? audio.duration
        : (link && Number(link.duration) > 0 ? Number(link.duration) : 0);
      /* 拖拽期间界面用指针比例（跟手），松手后回到 audio.time / 链接位置 */
      const dragRatioValue = seekDrag && dragRatio !== null ? dragRatio : null;
      const progressSec = dragRatioValue !== null
        ? dragRatioValue * (durationSec || 0)
        : (isLocal ? audio.time : linkPos);
      const progressPct = durationSec > 0
        ? Math.min(100, Math.max(0, (progressSec / durationSec) * 100))
        : (dragRatioValue !== null ? dragRatioValue * 100 : 0);
      const lines = isLocal ? localLyric.lines : lyric.lines;
      const lyricStatus = isLocal ? localLyric.status : lyric.status;
      /* 纯音乐 / 没歌词时歌词区不再空着（vv 2026-12-09）：纯音乐给一句固定文案，
         加载中 / 失败分开写；idle（未连接 / 无曲目）保持空白。 */
      const lyricEmptyText = lines.length
        ? ''
        : lyricStatus === 'loading'
          ? '歌词加载中…'
          : lyricStatus === 'error'
            ? '歌词加载失败'
            : lyricStatus === 'idle'
              ? ''
              : 'This is true music.我聆听.';
      const activeLine = isLocal
        ? (lines.length ? (() => {
            let index = -1;
            for (let i = 0; i < lines.length; i += 1) {
              if (lines[i].t > audio.time + MUSIC_LYRIC_LEAD) break;
              index = i;
            }
            return index;
          })() : -1)
        : lyricIndex;
      const lyricOffset = -(Math.max(0, activeLine) + 0.5) * lineH;

      const onPrev = () => {
        if (isLocal) {
          const next = pickNext(-1);
          if (next >= 0) selectTrack(next, true);
        } else action('previous');
      };
      const onTogglePlay = () => {
        if (isLocal) toggleLocalPlay();
        else action('toggle');
      };
      const onNext = () => {
        if (isLocal) {
          const next = pickNext(1);
          if (next >= 0) selectTrack(next, true);
        } else action('next');
      };
      const cycleOrder = () => {
        const index = PLAYER_ORDERS.findIndex((item) => item.id === order.id);
        const next = PLAYER_ORDERS[(index + 1) % PLAYER_ORDERS.length] || PLAYER_ORDERS[0];
        writePlayerConfig({ order: next.id });
      };

      const modeSwitch = h('div', {
        className: 'dsh-fn-music-modes dsh-mode',
        style: { '--dsh-mode-count': '2' },
      },
        h('div', {
          className: 'dsh-mode-thumb',
          style: { transform: isLocal ? 'translateX(100%)' : 'translateX(0%)' },
        }),
        h('div', {
          className: 'dsh-mode-item',
          'data-active': isLocal ? undefined : '',
          title: '链接模式：跟随网易云桌面版（SMTC）',
          onClick: () => switchSource('link'),
        }, '链接'),
        h('div', {
          className: 'dsh-mode-item',
          'data-active': isLocal ? '' : undefined,
          title: '本地模式：播放本机音频（文件 / 文件夹导入）',
          onClick: () => switchSource('local'),
        }, '本地'));

      const head = h('div', { className: 'dsh-fn-music-head' },
        h('span', { className: 'dsh-fn-music-titleslot' }, musicTitle('MUSIC', '音乐播放器')),
        h('span', { className: 'dsh-fn-music-modeslot' }, modeSwitch));

      /* 进度条只在本地模式出现：链接模式的播放位置由网易云自己控制，用户可能拖它自己的进度条，
         我们那条会算错（第40棒就是因为这个撤掉的，vv 2026-12-09 再次确认不要）。 */
      const progress = isLocal ? h('div', {
        ref: progressBarRef,
        className: 'dsh-fn-music-progress',
        'data-dragging': seekDrag ? '' : undefined,
        title: '拖动调整播放位置',
        onPointerDown: (event) => {
          event.preventDefault();
          seekDragRef.current = true;
          lastSeekAt.current = 0;
          setSeekDrag(true);
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch (error) { /* ignore */ }
          dragTo(event.clientX, true);
        },
        onPointerMove: (event) => { if (seekDragRef.current) dragTo(event.clientX, false); },
        onPointerUp: (event) => endSeek(event, true),
        onPointerCancel: (event) => endSeek(event, false),
        onLostPointerCapture: (event) => endSeek(event, false),
      },
        h('div', { className: 'dsh-fn-music-progress-fill', style: { width: progressPct.toFixed(2) + '%' } }),
        h('div', { className: 'dsh-fn-music-progress-knob', style: { left: progressPct.toFixed(2) + '%' } })) : null;

      /* 时间数字：放在进度条正上方、右对齐（和歌手同一行，省掉一行高度） */
      const timeRow = isLocal ? h('div', { className: 'dsh-fn-music-time' },
        musicClock(progressSec) + ' / ' + musicClock(durationSec)) : null;

      /* 音量条：拖动实时生效（元素音量跟手），松手写回配置；点击按钮开 / 关。 */
      const shownVolume = volPreview === null ? playerVolume : volPreview;
      const volumeTo = (clientX, commit) => {
        const bar = volumeBarRef.current;
        if (!bar) return;
        const rect = bar.getBoundingClientRect();
        if (!rect.width) return;
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const el = audioRef.current;
        if (el) { try { el.volume = ratio; } catch (error) { /* ignore */ } }
        if (commit) {
          setVolPreview(null);
          setPlayerCfg(writePlayerConfig({ volume: ratio }));
        } else {
          setVolPreview(ratio);
        }
      };
      const volumeRow = isLocal && volOpen ? h('div', {
        ref: volumeBarRef,
        className: 'dsh-fn-music-volume',
        title: '音量 ' + Math.round(shownVolume * 100) + '%',
        onPointerDown: (event) => {
          event.preventDefault();
          volDragRef.current = true;
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch (error) { /* ignore */ }
          volumeTo(event.clientX, false);
        },
        onPointerMove: (event) => { if (volDragRef.current) volumeTo(event.clientX, false); },
        onPointerUp: (event) => {
          volumeTo(event.clientX, true);
          volDragRef.current = false;
          try { event.currentTarget.releasePointerCapture(event.pointerId); } catch (error) { /* ignore */ }
        },
        onPointerCancel: (event) => { volumeTo(event.clientX, true); volDragRef.current = false; },
        onLostPointerCapture: (event) => { if (volDragRef.current) { volumeTo(event.clientX, true); volDragRef.current = false; } },
      },
        h('div', { className: 'dsh-fn-music-volume-fill', style: { width: (shownVolume * 100).toFixed(1) + '%' } }),
        h('div', { className: 'dsh-fn-music-volume-knob', style: { left: (shownVolume * 100).toFixed(1) + '%' } })) : null;

      const controlsRow = h('div', { className: 'dsh-fn-music-controls' },
        h('button', {
          type: 'button',
          className: 'dsh-fn-music-lrc',
          'data-on': lyricsVisible ? '' : undefined,
          'aria-pressed': lyricsVisible ? 'true' : 'false',
          title: lyricsVisible ? '关闭歌词' : '显示歌词',
          'aria-label': lyricsVisible ? '关闭歌词' : '显示歌词',
          onClick: toggleLyrics,
        }, musicLrcText()),
        source === 'link' && lyricGuard.hint
          ? h('span', { className: 'dsh-fn-music-lyrchint', title: '歌词无法同步 下一首即恢复' },
              h('span', null, '歌词无法同步'),
              h('span', null, '下一首即恢复'))
          : null,
        isLocal ? h('button', {
          type: 'button',
          className: 'dsh-fn-music-btn dsh-fn-music-listbtn',
          'data-on': listOpen ? '' : undefined,
          'aria-pressed': listOpen ? 'true' : 'false',
          title: '播放列表',
          'aria-label': '播放列表',
          onClick: () => setListOpen((value) => !value),
        }, musicIconList()) : null,
        isLocal ? h('button', {
          type: 'button',
          className: 'dsh-fn-music-btn dsh-fn-music-orderbtn',
          title: '播放顺序：' + order.label + '（点击切换）',
          'aria-label': '播放顺序：' + order.label,
          onClick: cycleOrder,
        }, musicOrderIcon(order.id)) : null,
        isLocal ? h('button', {
          type: 'button',
          className: 'dsh-fn-music-btn dsh-fn-music-volbtn',
          'data-on': volOpen ? '' : undefined,
          title: '音量 ' + Math.round(shownVolume * 100) + '%（点击调节）',
          'aria-label': '音量',
          onClick: () => setVolOpen((value) => !value),
        }, musicIconVolume(shownVolume)) : null,
        h('div', { className: 'dsh-fn-music-controls-right' },
          h('button', {
            type: 'button', className: 'dsh-fn-music-btn', disabled: !canPrev,
            title: '上一首', 'aria-label': '上一首', onClick: onPrev,
          }, musicIconPrev()),
          h('button', {
            type: 'button', className: 'dsh-fn-music-btn', disabled: !canToggle,
            title: isPlaying ? '暂停' : '播放', 'aria-label': isPlaying ? '暂停' : '播放', onClick: onTogglePlay,
          }, isPlaying ? musicIconPause() : musicIconPlay()),
          h('button', {
            type: 'button', className: 'dsh-fn-music-btn', disabled: !canNext,
            title: '下一首', 'aria-label': '下一首', onClick: onNext,
          }, musicIconNext())));

      const playlist = isLocal && listOpen
        ? h(MusicPlaylistFloat, {
            tracks: library.tracks,
            trackIndex,
            playing: audio.playing,
            busy: localBusy,
            scale,
            onClose: () => setListOpen(false),
            onSelect: (index) => selectTrack(index, true),
            onRemove: removeTrack,
            onReorder: reorderTracks,
            onImportFiles: () => { if (fileInputRef.current) fileInputRef.current.click(); },
            onImportDir: pickDirectory,
          })
        : null;

      return h('div', { className: plateClass, style: scaleStyle, 'data-mode': source, 'data-connected': isLocal ? undefined : (connected ? '' : undefined), 'data-layout': layout.id, 'data-lyrics': lyricsVisible ? 'on' : 'off', 'data-lyric-guard': lyricGuard.hint ? 'warn' : undefined },
        head,
        h('div', { className: 'dsh-fn-music-main' },
          isLocal && !localTrack
            ? h('div', { className: 'dsh-fn-music-cover dsh-fn-music-cover-hazard' }, h('span', null, '+'))
            : (coverSrc
                ? h('img', { className: 'dsh-fn-music-cover', src: coverSrc, alt: '' })
                : h('div', { className: 'dsh-fn-music-cover', 'data-empty': '' }, isLocal ? '♪' : (connected ? '♪' : '?'))),
          h('div', { className: 'dsh-fn-music-meta' },
            h('div', { className: 'dsh-fn-music-title', title: metaTitle }, metaTitle),
            h('div', { className: 'dsh-fn-music-sub' },
              h('div', { className: 'dsh-fn-music-artist', title: metaArtist }, metaArtist),
              timeRow),
            progress,
            volumeRow,
            controlsRow)),
        lyricsVisible ? h('div', { className: 'dsh-fn-music-lyric', ref: lyricRef, 'data-state': lines.length ? 'ready' : 'empty' },
          lines.length
            ? h('div', { className: 'dsh-fn-music-lyric-track', style: { transform: 'translateY(' + lyricOffset.toFixed(2) + 'px)' } },
                lines.map((line, index) => h('div', {
                  key: index,
                  className: 'dsh-fn-music-lyric-line',
                  'data-active': index === activeLine ? '' : undefined,
                  'data-past': index < activeLine ? '' : undefined,
                }, line.text)))
            : (lyricEmptyText ? h('div', { className: 'dsh-fn-music-lyric-empty' }, lyricEmptyText) : null)) : null,
        playlist,
        /* audio 常驻渲染：切回链接再切回来时，播放位置还在（切换模式时只暂停，不销毁元素） */
        h('audio', { ref: audioRef, preload: 'auto', style: { display: 'none' } }),
        h('input', {
          ref: fileInputRef,
          type: 'file',
          accept: 'audio/*',
          multiple: true,
          style: { display: 'none' },
          onChange: (event) => {
            const files = event.target.files;
            importFiles(files);
            event.target.value = '';
          },
        }));
    }

    const musicWidgetDef = {
      id: MUSIC_WIDGET_ID,
      label: '音乐播放器',
      editLabel: '音乐播放器',
      storageKey: MUSIC_RATIO_KEY,
      sizeKey: MUSIC_SIZE_KEY,
      defaultRatio: { rx: 0.40, ry: 0.55 },
      /* 组件编辑里不再给模式（2026-12-09，vv）：只剩一个「音乐播放器」，
         来源在组件标题栏上切；歌词区在时默认 320×190，关歌词会自己收短。 */
      defaultSize: { w: 320, h: 190 },
      minSize: { w: 200, h: 72 },
      maxSize: { w: 720, h: 480 },
      render: (widgetProps) => h(MusicPlayer, widgetProps),
    };

    const registerMusicWidget = () => {
      try {
        const list = Array.isArray(window.__DSH_EXV_PLUGIN_WIDGETS__)
          ? window.__DSH_EXV_PLUGIN_WIDGETS__
          : (window.__DSH_EXV_PLUGIN_WIDGETS__ = []);
        const index = list.findIndex((item) => item && item.id === musicWidgetDef.id);
        if (index >= 0) list[index] = musicWidgetDef;
        else list.push(musicWidgetDef);
        window.dispatchEvent(new CustomEvent(WIDGET_PLUGIN_EVENT));
      } catch (error) {
        /* 宿主不允许时静默：组件不出现，但不影响其它功能 */
      }
    };
    const unregisterMusicWidget = () => {
      try {
        const list = window.__DSH_EXV_PLUGIN_WIDGETS__;
        if (Array.isArray(list)) {
          const index = list.findIndex((item) => item && item.id === MUSIC_WIDGET_ID);
          if (index >= 0) list.splice(index, 1);
        }
        window.dispatchEvent(new CustomEvent(WIDGET_PLUGIN_EVENT));
      } catch (error) {
        /* ignore */
      }
    };

    /* 四角动态铭牌的角标背景：组件控制按钮（22×22）和播放列表窗口的按钮（46×20）共用这一套，
       悬停时四角沿 45° 外移 + 纯色填充 —— 和本体「动态角标」是同一套语言。 */
    const CORNER_MARKS = ' content: ""; position: absolute; inset: 0; pointer-events: none; opacity: 0.8; transition: inset .3s cubic-bezier(.4, 0, .2, 1), opacity .16s ease;'
      + ' background-image: linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .9), rgba(var(--dsh-accent-rgb, 0, 255, 240), .9)),'
      + ' linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .9), rgba(var(--dsh-accent-rgb, 0, 255, 240), .9)),'
      + ' linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .9), rgba(var(--dsh-accent-rgb, 0, 255, 240), .9)),'
      + ' linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .9), rgba(var(--dsh-accent-rgb, 0, 255, 240), .9)),'
      + ' linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .9), rgba(var(--dsh-accent-rgb, 0, 255, 240), .9)),'
      + ' linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .9), rgba(var(--dsh-accent-rgb, 0, 255, 240), .9)),'
      + ' linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .9), rgba(var(--dsh-accent-rgb, 0, 255, 240), .9)),'
      + ' linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .9), rgba(var(--dsh-accent-rgb, 0, 255, 240), .9));'
      + ' background-repeat: no-repeat;'
      + ' background-size: 5px 1.4px, 1.4px 5px, 5px 1.4px, 1.4px 5px, 5px 1.4px, 1.4px 5px, 5px 1.4px, 1.4px 5px;'
      + ' background-position: left top, left top, right top, right top, left bottom, left bottom, right bottom, right bottom;';

    /* 悬浮窗的「铭牌」四角：和本体 .dsh-clock-plate 同一套 L 形角标（16px 长、2px 粗、主色 .92） */
    const CORNER_FRAME = ' content: ""; position: absolute; inset: 0; z-index: 5; pointer-events: none; background: '
      + 'linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .92), rgba(var(--dsh-accent-rgb, 0, 255, 240), .92)) left top / 16px 2px no-repeat, '
      + 'linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .92), rgba(var(--dsh-accent-rgb, 0, 255, 240), .92)) left top / 2px 16px no-repeat, '
      + 'linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .92), rgba(var(--dsh-accent-rgb, 0, 255, 240), .92)) right top / 16px 2px no-repeat, '
      + 'linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .92), rgba(var(--dsh-accent-rgb, 0, 255, 240), .92)) right top / 2px 16px no-repeat, '
      + 'linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .92), rgba(var(--dsh-accent-rgb, 0, 255, 240), .92)) left bottom / 16px 2px no-repeat, '
      + 'linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .92), rgba(var(--dsh-accent-rgb, 0, 255, 240), .92)) left bottom / 2px 16px no-repeat, '
      + 'linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .92), rgba(var(--dsh-accent-rgb, 0, 255, 240), .92)) right bottom / 16px 2px no-repeat, '
      + 'linear-gradient(rgba(var(--dsh-accent-rgb, 0, 255, 240), .92), rgba(var(--dsh-accent-rgb, 0, 255, 240), .92)) right bottom / 2px 16px no-repeat;';

    const CSS = [
      '[data-composer-dock]:has([data-dsh-fn]) { position: relative; z-index: 70; }',
      '.dsh-fn-wrap { position: relative; display: inline-flex; align-items: center; order: 99; }',
      '.dsh-fn-pill { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; margin: 0; background: transparent !important; border: 0; border-radius: 0; color: var(--dsh-accent-text, #00fff0); font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px); line-height: 20px; white-space: nowrap; cursor: pointer; }',
      '.dsh-fn-wrap:hover .dsh-fn-pill.dsh-fn-pill.dsh-fn-pill, .dsh-fn-pill[aria-expanded="true"] { background: var(--dsh-accent-text, #00fff0) !important; color: var(--dsh-accent-ink, #04070A) !important; box-shadow: none !important; }',
      '.dsh-fn-pill-label { opacity: 0.66; margin-right: 4px; }',
      '.dsh-fn-pill-value { font-variant-numeric: tabular-nums; }',
      '.dsh-fn-wrap:hover .dsh-fn-pill .dsh-fn-pill-label, .dsh-fn-pill[aria-expanded="true"] .dsh-fn-pill-label { opacity: 0.8; }',
      '.dsh-fn-digits { display: inline-flex; align-items: flex-end; gap: 2px; }',
      '.dsh-fn-seg { display: block; overflow: visible; border: 0; background-color: transparent; }',
      '.dsh-fn-seg .dsh-fn-on { fill: var(--dsh-accent, #00fff0); }',
      '.dsh-fn-seg .dsh-fn-off { fill: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.14); }',
      '.dsh-fn-yen { overflow: visible; }',
      '.dsh-fn-yen path { fill: none; stroke: var(--dsh-accent, #00fff0); }',
      '.dsh-fn-curtext { color: var(--dsh-accent, #00fff0); line-height: 1; }',
      '.dsh-fn-dot { width: 3px; height: 3px; margin: 0 1px 3px; background: var(--dsh-accent, #00fff0); align-self: flex-end; }',
      '.dsh-fn-dash { font-size: 22px; letter-spacing: 0.06em; color: var(--dsh-accent-text, #00fff0); opacity: 0.7; line-height: 26px; }',
      '.dsh-fn-panel { position: absolute; right: 0; bottom: calc(100% + 10px); width: 320px; max-width: calc(100vw - 24px); box-sizing: border-box; padding: 12px 14px 13px; background: #05080b; border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.55); box-shadow: 0 0 22px rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.18), inset 0 0 26px rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.05); color: var(--dsh-accent-text, #00fff0); z-index: 90; font-size: 13px; animation: dsh-fn-in 0.14s ease-out; }',
      '.dsh-fn-corner { position: absolute; width: 9px; height: 9px; pointer-events: none; border: 0 solid var(--dsh-accent, #00fff0); }',
      '.dsh-fn-corner[data-c="tl"] { left: -1px; top: -1px; border-left-width: 2px; border-top-width: 2px; }',
      '.dsh-fn-corner[data-c="tr"] { right: -1px; top: -1px; border-right-width: 2px; border-top-width: 2px; }',
      '.dsh-fn-corner[data-c="bl"] { left: -1px; bottom: -1px; border-left-width: 2px; border-bottom-width: 2px; }',
      '.dsh-fn-corner[data-c="br"] { right: -1px; bottom: -1px; border-right-width: 2px; border-bottom-width: 2px; }',
      '.dsh-fn-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; line-height: 18px; }',
      '.dsh-fn-cap { font-size: 12px; line-height: 18px; letter-spacing: 0.10em; opacity: 0.8; white-space: nowrap; }',
      '.dsh-fn-amount { display: flex; align-items: flex-end; gap: 6px; margin: 6px 0 0; min-height: 26px; line-height: 1; }',
      '.dsh-fn-rule { height: 1px; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.45); margin: 12px 0; }',
      '.dsh-fn-weektokens { margin-top: 10px; font-size: 13px; line-height: 18px; letter-spacing: 0.03em; font-variant-numeric: tabular-nums; white-space: nowrap; }',
      '.dsh-fn-chart { margin-top: 12px; }',
      '.dsh-fn-bars { display: flex; align-items: flex-end; gap: 6px; height: 46px; }',
      '.dsh-fn-barwrap { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; height: 100%; min-width: 0; }',
      '.dsh-fn-value { width: 100%; text-align: center; font-size: 10px; line-height: 13px; margin-bottom: 3px; opacity: 0.62; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; }',
      '.dsh-fn-bar { position: relative; width: 100%; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.34); }',
      '.dsh-fn-bar::after { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 2px; background: var(--dsh-accent, #00fff0); }',
      '.dsh-fn-bar-empty { background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.12); }',
      '.dsh-fn-bar-empty::after { background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.38); }',
      '.dsh-fn-axis { height: 1px; margin-top: 2px; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.55); }',
      '.dsh-fn-days { display: flex; gap: 6px; margin-top: 6px; }',
      '.dsh-fn-day { flex: 1; text-align: center; font-size: 10px; line-height: 14px; opacity: 0.45; }',
      /* 音乐播放器：容器 / 四角 / 阴影 / 内边距全部复用本体的 .dsh-clock-plate，
         这里只管版式、排版和内容。
         本体那套铭牌的 1px 线框来自 .dsh-widget-balance 的 border 简写，功能包组件没有那个类，
         所以这里显式补一条同款半透明线框（颜色 / 粗细和本体铭牌一致：rgba(accent, .34)、1px）。 */
      /* 音乐播放器要能点：非编辑态也要接管指针（本体的 HUD 组件默认 pointer-events:none、
         z-index:-1，只给「看」不给「点」）。抬到聊天内容之上、设置等弹层之下，编辑态仍由本体接管。 */
      '.dsh-widget[data-widget-id="dsh-exv-fn-music"]:not(.is-editing) { pointer-events: auto; z-index: 12; }',
      /* LRC 收起 / 展开时的卡片高度过渡（vv 2026-12-10：避免生硬）。
         只过渡宽高，不碰 left / top；编辑态关掉（拖拽 / 缩放手柄要跟手）。
         高度变化来自宿主给的内联 style，CSS transition 会把它动画化。 */
      '.dsh-widget[data-widget-id="dsh-exv-fn-music"]:not(.is-editing) { transition: width .24s cubic-bezier(.4, 0, .2, 1), height .24s cubic-bezier(.4, 0, .2, 1); }',
      '.dsh-fn-music { position: relative; box-sizing: border-box; width: 100%; height: 100%; display: flex; flex-direction: column; gap: calc(8px * var(--dsh-fn-music-s, 1)); background: rgba(0, 0, 0, 0.58); border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.34); color: var(--dsh-accent-text, #00fff0); font-variant-numeric: tabular-nums; }',
      /* 内边距按比例缩放：本体 .dsh-clock-plate 的 padding 是固定 12/20/11，这里用双重类名压过它 */
      '.dsh-fn-music.dsh-clock-plate { padding: calc(12px * var(--dsh-fn-music-s, 1)) calc(20px * var(--dsh-fn-music-s, 1)) calc(11px * var(--dsh-fn-music-s, 1)); }',
      /* 标题行：标题贴左上角、模式切换贴右上角（vv 2026-12-09 定的对齐口径）；
         卡片变宽时多出来的宽度全部变成两者之间的间距，标题本身不放大。 */
      '.dsh-fn-music-head { position: relative; display: flex; align-items: center; justify-content: space-between; gap: calc(8px * var(--dsh-fn-music-s, 1)); min-height: calc(18px * var(--dsh-fn-music-s, 1)); }',
      '.dsh-fn-music-title-fallback { display: flex; align-items: baseline; gap: 6px; font-size: calc(13px * var(--dsh-fn-music-s, 1)); letter-spacing: 0.3em; line-height: calc(18px * var(--dsh-fn-music-s, 1)); color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.80); }',
      '.dsh-fn-music-title-cn { letter-spacing: 0.18em; }',
      '.dsh-fn-music-badge { position: absolute; right: 0; top: 50%; transform: translateY(-50%); padding: 0 4px; font-size: 9px; line-height: 13px; letter-spacing: 0.12em; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.55); border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.30); }',
      /* 主体：封面贴左、控制按钮组贴右；中间的文字区吃掉剩余宽度。
         多出来的高度全给歌词区（组件拉高 = 多露几行），封面和控件按比例放大。 */
      '.dsh-fn-music-main { flex: 0 0 auto; display: flex; align-items: center; gap: calc(12px * var(--dsh-fn-music-s, 1)); }',
      /* 关掉歌词时主体吃掉剩余高度（不再留一块空的黑区） */
      '.dsh-fn-music[data-lyrics="off"] .dsh-fn-music-main { flex: 1 1 auto; }',
      '.dsh-fn-music-cover { flex: none; width: calc(72px * var(--dsh-fn-music-s, 1)); height: calc(72px * var(--dsh-fn-music-s, 1)); box-sizing: border-box; object-fit: cover; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.06); border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.35); }',
      '.dsh-fn-music-cover[data-empty] { display: flex; align-items: center; justify-content: center; font-size: calc(26px * var(--dsh-fn-music-s, 1)); opacity: 0.5; }',
      /* 本地模式空白态：半透明警戒线底（滚动）+ 中间一个 + */
      '.dsh-fn-music-cover-hazard { position: relative; overflow: hidden; display: flex; align-items: center; justify-content: center; background-color: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.04); }',
      '.dsh-fn-music-cover-hazard::before { content: ""; position: absolute; inset: -50%; background-image: repeating-linear-gradient(45deg, rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.16) 0 6px, rgba(var(--dsh-accent-rgb, 0, 255, 240), 0) 6px 12px); animation: dsh-fn-hazard 2.4s linear infinite; }',
      '.dsh-fn-music-cover-hazard span { position: relative; font-size: calc(24px * var(--dsh-fn-music-s, 1)); line-height: 1; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.9); }',
      '@keyframes dsh-fn-hazard { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(17px, 17px, 0); } }',
      '@media (prefers-reduced-motion: reduce) { .dsh-fn-music-cover-hazard::before { animation: none; } }',
      '.dsh-fn-music-meta { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: calc(3px * var(--dsh-fn-music-s, 1)); }',
      '.dsh-fn-music-title { font-size: calc(15px * var(--dsh-fn-music-s, 1)); line-height: calc(19px * var(--dsh-fn-music-s, 1)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.dsh-fn-music-sub { display: flex; align-items: baseline; gap: calc(6px * var(--dsh-fn-music-s, 1)); min-width: 0; }',
      '.dsh-fn-music-artist { flex: 1 1 auto; min-width: 0; font-size: calc(12px * var(--dsh-fn-music-s, 1)); line-height: calc(15px * var(--dsh-fn-music-s, 1)); opacity: 0.72; letter-spacing: 0.05em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      /* 时间数字：进度条正上方、右对齐 */
      '.dsh-fn-music-time { flex: none; font-size: calc(10px * var(--dsh-fn-music-s, 1)); line-height: calc(15px * var(--dsh-fn-music-s, 1)); letter-spacing: 0.04em; font-variant-numeric: tabular-nums; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.78); }',
      /* 控制行：LRC 歌词开关在左，三个控制按钮靠右。
         按钮套本体「动态角标」那套（右上角工具按钮）：透明底、无边框、四角 5px 细 L，
         悬停时四角沿 45° 外移 3px 并淡入，同时纯色填充、内容转黑；LRC 是静态框（不带动画）。 */
      '.dsh-fn-music-controls { display: flex; align-items: center; gap: calc(6px * var(--dsh-fn-music-s, 1)); min-width: 0; }',
      '.dsh-fn-music-controls-right { margin-left: auto; display: flex; align-items: center; gap: calc(6px * var(--dsh-fn-music-s, 1)); }',
      '.dsh-fn-music-lrc { flex: none; height: calc(24px * var(--dsh-fn-music-s, 1)); padding: 0 calc(7px * var(--dsh-fn-music-s, 1)); display: inline-flex; align-items: center; justify-content: center; gap: 0; background: transparent !important; border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.52) !important; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.86) !important; font-size: calc(11px * var(--dsh-fn-music-s, 1)); line-height: 1; letter-spacing: 0.14em; cursor: pointer; transition: background-color .16s ease, color .16s ease, border-color .16s ease, box-shadow .16s ease; }',
      /* LRC 换回普通文本后高亮可以用「实心 + 反色字」这一套（和三个控制按钮悬停时同一套）；
         关闭态不压整块透明度，只把颜色降到 0.78，小卡片上仍然读得出来。 */
      '.dsh-fn-music-lrc[data-on] { background: var(--dsh-accent, #00fff0) !important; border-color: var(--dsh-accent, #00fff0) !important; color: var(--dsh-accent-ink, #04070A) !important; box-shadow: 0 0 10px rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.24); }',
      '.dsh-fn-music-lrc:not([data-on]) { color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.78) !important; }',
      '.dsh-fn-music-lrc:hover { border-color: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.9) !important; }',
      '.dsh-fn-music-lrc:not([data-on]):hover { color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 1) !important; }',
      /* 跟随全局英文字体：不写 font-family，纯继承（全局字体替换改的是 html / body 的 font-family），
         只保证字号 / 字距 / 行高在这颗 20px 高的小按钮里稳定。 */
      '.dsh-fn-music-lrc-text { font-family: inherit; font-size: calc(11px * var(--dsh-fn-music-s, 1)); line-height: 1; letter-spacing: 0.14em; }',
      /* 防穿帮提示：LRC 按钮右侧的两行小字（只在链接模式、时间轴不可信时出现）。
         一句一行、不带标点（vv 2026-12-10 定的口径）；占剩余宽度，不接指针。 */
      '.dsh-fn-music-lyrchint { flex: 0 1 auto; min-width: 0; display: inline-flex; flex-direction: column; justify-content: center; gap: 1px; font-size: calc(9px * var(--dsh-fn-music-s, 1)); line-height: 1.05; letter-spacing: 0.02em; white-space: nowrap; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.62); pointer-events: none; }',
      '.dsh-fn-music-lyrchint span { display: block; overflow: hidden; text-overflow: ellipsis; }',
      '@media (prefers-reduced-motion: reduce) { .dsh-fn-music-lrc { transition: none; } }',
      /* 标题栏右上角的「链接 / 本地」开关：复用本体的分段滑块（.dsh-mode），只把它压小。
         必须包一层固定宽度的 slot —— .dsh-mode 自己是 width:100%，直接放进 head 会把标题挤成竖排。 */
      '.dsh-fn-music-titleslot { flex: none; min-width: 0; white-space: nowrap; zoom: var(--dsh-fn-music-s, 1); }',
      '.dsh-fn-music-modeslot { flex: none; width: 84px; zoom: calc(var(--dsh-fn-music-s, 1) * 1.18); }',
      '.dsh-fn-music-modes { width: 100%; }',
      '.dsh-fn-music-modes .dsh-mode-item { padding: 2px 0; font-size: 9px; line-height: 1.2; letter-spacing: 0.04em; }',
      /* 主体：标题 / 歌手 / 进度 / 控制几行，行距按比例 */
      '.dsh-fn-music-meta { gap: calc(3px * var(--dsh-fn-music-s, 1)); }',
      /* 进度条（只在本地模式渲染）：可拖 seek */
      '.dsh-fn-music-progress { position: relative; flex: none; height: calc(12px * var(--dsh-fn-music-s, 1)); display: flex; align-items: center; cursor: pointer; touch-action: none; }',
      '.dsh-fn-music-progress::before { content: ""; position: absolute; left: 0; right: 0; height: 4px; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.20); transition: background-color .12s ease; }',
      '.dsh-fn-music-progress:hover::before { background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.34); }',
      '.dsh-fn-music-progress-fill { position: absolute; left: 0; height: 4px; background: var(--dsh-accent, #00fff0); box-shadow: 0 0 6px rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.55); pointer-events: none; }',
      '.dsh-fn-music-progress-knob { position: absolute; width: calc(8px * var(--dsh-fn-music-s, 1)); height: calc(8px * var(--dsh-fn-music-s, 1)); margin-left: calc(-4px * var(--dsh-fn-music-s, 1)); background: var(--dsh-accent, #00fff0); box-shadow: 0 0 8px rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.8); pointer-events: none; transition: width .12s ease, height .12s ease, margin .12s ease; }',
      '.dsh-fn-music-progress[data-dragging] { cursor: grabbing; }',
      '.dsh-fn-music-progress[data-dragging] .dsh-fn-music-progress-knob { width: calc(11px * var(--dsh-fn-music-s, 1)); height: calc(11px * var(--dsh-fn-music-s, 1)); margin-left: calc(-5.5px * var(--dsh-fn-music-s, 1)); box-shadow: 0 0 14px rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.95); }',
      '@media (prefers-reduced-motion: reduce) { .dsh-fn-music-progress::before { transition: none; } .dsh-fn-music-progress-knob { transition: none; } }',
      /* 音量条：只在本地模式、点喇叭按钮后出现；和进度条同一套细线 + 小方块旋钮 */
      '.dsh-fn-music-volume { position: relative; flex: none; height: calc(14px * var(--dsh-fn-music-s, 1)); display: flex; align-items: center; cursor: pointer; touch-action: none; }',
      '.dsh-fn-music-volume::before { content: ""; position: absolute; left: 0; right: 0; height: 3px; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.18); }',
      '.dsh-fn-music-volume-fill { position: absolute; left: 0; height: 3px; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.85); pointer-events: none; }',
      '.dsh-fn-music-volume-knob { position: absolute; width: calc(7px * var(--dsh-fn-music-s, 1)); height: calc(7px * var(--dsh-fn-music-s, 1)); margin-left: calc(-3.5px * var(--dsh-fn-music-s, 1)); background: var(--dsh-accent, #00fff0); pointer-events: none; }',
      '.dsh-fn-music-volbtn[data-on] { color: var(--dsh-accent-text, #00fff0); }',
      /* 本地模式：没有曲目时的两个导入入口 */
      '.dsh-fn-music-import { flex: none; display: flex; align-items: center; gap: 6px; }',
      '.dsh-fn-music-import-btn { flex: none; height: 20px; padding: 0 8px; background: transparent !important; border: 1px dashed rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.55) !important; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.85) !important; font-size: 10px; line-height: 20px; letter-spacing: 0.08em; cursor: pointer; }',
      '.dsh-fn-music-import-btn:hover { border-style: solid !important; border-color: var(--dsh-accent, #00fff0) !important; color: var(--dsh-accent-text, #00fff0) !important; }',
      '.dsh-fn-music-import-hint { min-width: 0; font-size: 9px; letter-spacing: 0.06em; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      /* 播放列表：可拖动悬浮窗（portal 到 body），做成铭牌样式：黑底 + 1px 边框 + 四角 L 角标 */
      '.dsh-fn-music-float-anchor { position: fixed; z-index: 2147483000; pointer-events: none; }',
      '.dsh-fn-music-float { position: relative; pointer-events: auto; width: calc(340px * var(--dsh-ui, 1)); max-height: min(calc(520px * var(--dsh-ui, 1)), calc(100vh - 32px)); display: flex; flex-direction: column; box-sizing: border-box; background: rgba(5, 8, 11, 0.94); border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.55); box-shadow: 0 14px 34px rgba(0, 0, 0, 0.6), 0 0 18px rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.14); color: var(--dsh-accent-text, #00fff0); }',
      '.dsh-fn-music-float::before {' + CORNER_FRAME + ' }',
      '.dsh-fn-music-float-head { flex: none; display: flex; align-items: center; gap: calc(10px * var(--dsh-ui, 1)); padding: calc(9px * var(--dsh-ui, 1)) calc(12px * var(--dsh-ui, 1)); border-bottom: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.25); cursor: grab; user-select: none; touch-action: none; }',
      '.dsh-fn-music-float-head:active { cursor: grabbing; }',
      '.dsh-fn-music-float-title { flex: 1 1 auto; min-width: 0; font-size: 13px; letter-spacing: 0.06em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.9); }',
      '.dsh-fn-music-float-actions { flex: none; display: flex; align-items: center; gap: calc(6px * var(--dsh-ui, 1)); }',
      '.dsh-fn-music-float-close { flex: none; width: 18px; height: 18px; padding: 0; background: transparent !important; border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.45) !important; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.8) !important; font-size: 12px; line-height: 16px; cursor: pointer; }',
      '.dsh-fn-music-float-close:hover { background: var(--dsh-accent, #00fff0) !important; color: var(--dsh-accent-ink, #04070A) !important; }',
      '.dsh-fn-music-float-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }',
      '.dsh-fn-music-float-empty { min-height: 6px; }',
      '.dsh-fn-music-float-note { padding: calc(14px * var(--dsh-ui, 1)); font-size: 12px; line-height: 19px; letter-spacing: 0.03em; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.62); }',
      '.dsh-fn-music-list-thumb { flex: none; width: calc(24px * var(--dsh-ui, 1)); height: calc(24px * var(--dsh-ui, 1)); box-sizing: border-box; object-fit: cover; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.06); border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.32); }',
      '.dsh-fn-music-list-thumb[data-empty] { display: block; }',
      '.dsh-fn-music-list-act { height: 16px; padding: 0 5px; background: transparent !important; border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.45) !important; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.8) !important; font-size: 9px; line-height: 16px; cursor: pointer; }',
      '.dsh-fn-music-list-act:hover { background: var(--dsh-accent, #00fff0) !important; color: var(--dsh-accent-ink, #04070A) !important; }',
      '.dsh-fn-music-list-busy { max-width: 110px; font-size: 10px; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.dsh-fn-music-list-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }',
      '.dsh-fn-music-list-row { display: flex; align-items: center; gap: calc(9px * var(--dsh-ui, 1)); height: calc(32px * var(--dsh-ui, 1)); padding: 0 calc(10px * var(--dsh-ui, 1)); font-size: 13px; cursor: pointer; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.75); }',
      '.dsh-fn-music-list-row:hover { background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.10); }',
      '.dsh-fn-music-list-row[data-active] { background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.16); color: var(--dsh-accent-text, #00fff0); }',
      '.dsh-fn-music-list-row[data-playing] .dsh-fn-music-list-idx { color: var(--dsh-accent, #00fff0); }',
      '.dsh-fn-music-list-idx { flex: none; width: calc(22px * var(--dsh-ui, 1)); font-size: 11px; letter-spacing: 0.06em; opacity: 0.65; }',
      '.dsh-fn-music-list-name { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.dsh-fn-music-list-lrc { flex: none; padding: 0 calc(5px * var(--dsh-ui, 1)); font-size: 10px; line-height: 16px; letter-spacing: 0.08em; border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.6); color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.85); }',
      /* 行内「播放」按钮：默认隐形，悬停 / 焦点时浮出（vv 2026-12-09 收尾项） */
      '.dsh-fn-music-list-play { flex: none; width: calc(20px * var(--dsh-ui, 1)); height: calc(20px * var(--dsh-ui, 1)); display: inline-flex; align-items: center; justify-content: center; padding: 0; background: transparent !important; border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.45) !important; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.85) !important; opacity: 0; transition: opacity .12s ease; cursor: pointer; }',
      '.dsh-fn-music-list-row:hover .dsh-fn-music-list-play, .dsh-fn-music-list-row:focus-within .dsh-fn-music-list-play { opacity: 1; }',
      '.dsh-fn-music-list-play:hover { background: var(--dsh-accent, #00fff0) !important; color: var(--dsh-accent-ink, #04070A) !important; }',
      '.dsh-fn-music-list-play svg { width: 11px; height: 11px; }',
      '@media (prefers-reduced-motion: reduce) { .dsh-fn-music-list-play { transition: none; } }',
      '.dsh-fn-music-list-del { flex: none; width: calc(20px * var(--dsh-ui, 1)); height: calc(20px * var(--dsh-ui, 1)); padding: 0; background: transparent !important; border: 0 !important; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.5) !important; font-size: 15px; line-height: calc(20px * var(--dsh-ui, 1)); cursor: pointer; }',
      '.dsh-fn-music-list-del:hover { color: var(--dsh-accent-text, #00fff0) !important; }',
      /* 行尾的拖拽手柄（四列小点，和小本本待办同一套）+ 拖起时的抬升样式 */
      '.dsh-fn-music-list-grip { flex: none; width: calc(14px * var(--dsh-ui, 1)); height: calc(22px * var(--dsh-ui, 1)); background-image: radial-gradient(circle at 1.5px 1.5px, rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.8) 1px, rgba(0, 0, 0, 0) 1.4px); background-size: calc(4.5px * var(--dsh-ui, 1)) calc(4.5px * var(--dsh-ui, 1)); opacity: 0.42; cursor: grab; touch-action: none; }',
      '.dsh-fn-music-list-row:hover .dsh-fn-music-list-grip { opacity: 0.9; }',
      '.dsh-fn-music-list-row[data-dragging] { position: relative; z-index: 3; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.16); box-shadow: 0 0 12px rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.28); }',
      '.dsh-fn-music-list-row[data-dragging] .dsh-fn-music-list-grip { cursor: grabbing; opacity: 1; }',
      '.dsh-fn-music-list-empty { padding: 10px 8px; font-size: 10px; line-height: 14px; letter-spacing: 0.06em; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.5); }',
      '.dsh-fn-music-listbtn[data-on], .dsh-fn-music-orderbtn { color: var(--dsh-accent-text, #00fff0); }',
      '.dsh-fn-music-btn { position: relative; flex: none; width: calc(22px * var(--dsh-fn-music-s, 1)); height: calc(22px * var(--dsh-fn-music-s, 1)); padding: 0; display: inline-flex; align-items: center; justify-content: center; background: transparent !important; border: 0 !important; box-shadow: none !important; color: var(--dsh-accent-text, #00fff0) !important; line-height: 1; cursor: pointer; }',
      '.dsh-fn-music-btn svg { width: calc(12px * var(--dsh-fn-music-s, 1)); height: calc(12px * var(--dsh-fn-music-s, 1)); }',
      /* 播放顺序图标：alpha mask 贴片（宽高由 JS 按原图比例给），颜色 = currentColor */
      '.dsh-fn-music-modeicon { display: block; background-color: currentColor; }',
      '.dsh-fn-music-btn::after {' + CORNER_MARKS + ' }',
      '.dsh-fn-music-btn:hover:not(:disabled), .dsh-fn-music-btn:focus-visible { background: var(--dsh-accent, #00fff0) !important; color: var(--dsh-accent-ink, #04070A) !important; }',
      '.dsh-fn-music-btn:hover:not(:disabled)::after, .dsh-fn-music-btn:focus-visible::after { inset: -3px; opacity: 1; }',
      '.dsh-fn-music-btn:disabled { opacity: 0.3; cursor: default; }',
      '.dsh-fn-music-btn:disabled::after { inset: 0; }',
      '@media (prefers-reduced-motion: reduce) { .dsh-fn-music-btn::after { transition: none; } }',
      /* 播放列表窗口右上那三颗：动态铭牌（和组件控制按钮同一套四角），统一 52×24、统一字号 */
      '.dsh-fn-plate-btn { position: relative; flex: none; width: 52px; height: 24px; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: transparent !important; border: 0 !important; box-shadow: none !important; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.88) !important; font-size: 11px; line-height: 1; letter-spacing: 0.02em; white-space: nowrap; cursor: pointer; }',
      '.dsh-fn-plate-btn::after {' + CORNER_MARKS + ' }',
      '.dsh-fn-plate-btn:hover, .dsh-fn-plate-btn:focus-visible { background: var(--dsh-accent, #00fff0) !important; color: var(--dsh-accent-ink, #04070A) !important; }',
      '.dsh-fn-plate-btn:hover::after, .dsh-fn-plate-btn:focus-visible::after { inset: -3px; opacity: 1; }',
      /* 播放列表窗口角上三颗：静态铭牌四角（不高亮不动）+ 图标 + 悬停展开文字。
         收起态是正方形（min-width = 高度），文字展开靠 max-width；不用实线框，
         也不再常驻「图标 + 间距 + 空文字」的右侧空隙（间距只在展开时出现）。 */
      '.dsh-fn-music-float-btn { position: relative; flex: none; box-sizing: border-box; min-width: calc(24px * var(--dsh-ui, 1)); height: calc(24px * var(--dsh-ui, 1)); display: inline-flex; align-items: center; justify-content: flex-start; gap: 0; padding: 0 calc(5px * var(--dsh-ui, 1)); background: transparent !important; border: 0 !important; box-shadow: none !important; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.9) !important; font-size: 11px; line-height: 1; letter-spacing: 0.04em; white-space: nowrap; cursor: pointer; transition: background-color .16s ease, color .16s ease; }',
      '.dsh-fn-music-float-btn::after {' + CORNER_MARKS + ' }',
      '.dsh-fn-music-float-btn svg { flex: none; display: block; width: 13px; height: 13px; }',
      '.dsh-fn-music-float-btn-text { display: block; max-width: 0; opacity: 0; overflow: hidden; white-space: nowrap; transition: max-width .18s ease, opacity .14s ease, margin-left .18s ease; }',
      '.dsh-fn-music-float-btn:hover, .dsh-fn-music-float-btn:focus-visible { background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.18) !important; color: var(--dsh-accent-text, #00fff0) !important; }',
      '.dsh-fn-music-float-btn:hover .dsh-fn-music-float-btn-text, .dsh-fn-music-float-btn:focus-visible .dsh-fn-music-float-btn-text { max-width: 70px; opacity: 1; margin-left: calc(4px * var(--dsh-ui, 1)); }',
      '@media (prefers-reduced-motion: reduce) { .dsh-fn-music-float-btn-text { transition: none; } }',
      '@media (prefers-reduced-motion: reduce) { .dsh-fn-plate-btn::after { transition: none; } }',
      /* 歌词区：卡片最下方，一条 1px 分隔线隔开；轨道用 translateY 滚动，当前行居中亮起。
         上下各留一段渐隐遮罩，滚出边界的行自然消失。行高走 --dsh-fn-music-line（= 17px × 缩放），
         JS 那边的 translateY 用同一个值算。 */
      '.dsh-fn-music-lyric { position: relative; flex: 1 1 auto; min-height: 0; margin-top: 2px; padding-top: calc(7px * var(--dsh-fn-music-s, 1)); border-top: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.28); overflow: hidden; -webkit-mask-image: linear-gradient(180deg, transparent, #000 26%, #000 74%, transparent); mask-image: linear-gradient(180deg, transparent, #000 26%, #000 74%, transparent); }',
      '.dsh-fn-music-lyric-track { position: absolute; left: 0; right: 0; top: 50%; transition: transform .38s cubic-bezier(.22, .61, .36, 1); }',
      /* 歌词区展开时淡入（卡片高度由上面的 host 过渡一起动，避免整块"啪"地弹出来） */
      '@keyframes dsh-fn-lyric-in { from { opacity: 0; transform: translateY(-3px); } to { opacity: 1; transform: none; } }',
      '.dsh-fn-music-lyric { animation: dsh-fn-lyric-in .22s ease-out; }',
      '.dsh-fn-music-lyric-line { height: var(--dsh-fn-music-line, 17px); line-height: var(--dsh-fn-music-line, 17px); font-size: calc(11px * var(--dsh-fn-music-s, 1)); letter-spacing: 0.04em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.38); }',
      '.dsh-fn-music-lyric-line[data-past] { color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.24); }',
      '.dsh-fn-music-lyric-line[data-active] { color: var(--dsh-accent-text, #00fff0); text-shadow: 0 0 8px rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.55); }',
      '.dsh-fn-music-lyric-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding-top: calc(4px * var(--dsh-fn-music-s, 1)); font-size: calc(11px * var(--dsh-fn-music-s, 1)); letter-spacing: 0.05em; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.5); white-space: nowrap; }',
      '.dsh-fn-music-mini { display: flex; align-items: center; gap: 8px; min-width: 0; }',
      '.dsh-fn-music-mini-cover { flex: none; width: 40px; height: 40px; box-sizing: border-box; object-fit: cover; border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.35); }',
      '.dsh-fn-music-mini-cover[data-empty] { display: block; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.06); }',
      '.dsh-fn-music-mini-text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }',
      '.dsh-fn-music-mini .dsh-fn-music-title { font-size: 12px; line-height: 15px; }',
      '.dsh-fn-music-mini .dsh-fn-music-artist { font-size: 10px; line-height: 12px; }',
      '.dsh-fn-music-playdot { flex: none; width: 6px; height: 6px; background: rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.35); }',
      '.dsh-fn-music-playdot[data-playing] { background: var(--dsh-accent, #00fff0); box-shadow: 0 0 8px rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.8); }',
      '.dsh-fn-music-empty { flex: 1 1 auto; display: flex; align-items: center; justify-content: center; font-size: 11px; letter-spacing: 0.18em; opacity: 0.5; }',
      /* 全局字体替换（第40棒）：预设字体都用 local() 包一层 @font-face，
         这样即使系统 CSS 认不到某个 family（Borda-Medium）也能拿到字形。 */
      ...FONT_FACE_RULES,
      /* 字体预览块：字体由行内 style 直接给，所以不会被全局字体覆盖影响，看到的就是候选字体本身 */
      '.dsh-fn-font-preview { display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; padding: 12px 14px 13px; border: 1px solid rgba(var(--dsh-accent-rgb, 0, 255, 240), 0.34); background: rgba(0, 0, 0, 0.45); color: var(--dsh-accent-text, #00fff0); }',
      '.dsh-fn-font-preview-cap { font-size: 11px; letter-spacing: 0.16em; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.55); }',
      '.dsh-fn-font-preview-block { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
      '.dsh-fn-font-preview-meta { font-size: 10px; letter-spacing: 0.06em; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.45); }',
      '.dsh-fn-font-preview-sample { font-size: 17px; line-height: 24px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.dsh-fn-font-preview-sample[data-mixed] { font-size: 15px; line-height: 22px; color: rgba(var(--dsh-accent-text-rgb, 0, 255, 240), 0.88); }',
      '@keyframes dsh-fn-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }',
      '@media (prefers-reduced-motion: reduce) { .dsh-fn-panel { animation: none; } .dsh-fn-music-lyric-track { transition: none; } .dsh-fn-music-lyric { animation: none; } .dsh-widget[data-widget-id="dsh-exv-fn-music"] { transition: none; } }',
    ].join('\n');

    return {
      inject: ['slots', 'remote', 'remote.account'],
      apply(ctx) {
        const style = document.createElement('style');
        style.setAttribute('data-dsh-fn', STYLE_ID);
        style.textContent = CSS;
        document.head.appendChild(style);
        ctx.effect(() => () => style.remove());

        const reader = balanceRead(ctx);
        ctx.effect(() => audioEngine.attachUnlock());
        registerFunctionPack();
        /* 全局字体：启动时按已保存的配置套一次（两个都「默认」时不注入任何覆盖）。
           registerFunctionPack 里已经读过宿主字体栈，这里注入覆盖不会污染那次读取。 */
        applyFontStyle();
        ctx.effect(() => () => {
          const fontStyle = document.getElementById(FONT_STYLE_ID);
          if (fontStyle && fontStyle.parentNode) fontStyle.parentNode.removeChild(fontStyle);
        });
        /* 音乐播放器占位组件：注册到本体的 HUD 组件扩展点；卸载时撤掉，不留孤儿定义。 */
        registerMusicWidget();
        ctx.effect(() => () => unregisterMusicWidget());
        /* 客户端构建标记：改完刷新后让 vv 在控制台跑
           window.__DSH_EXV_FN_MUSIC_BUILD__ 就能确认新代码是否真的加载了。 */
        try { window.__DSH_EXV_FN_MUSIC_BUILD__ = BUILD; } catch (error) { /* ignore */ }
        window.__DSH_EXV_FN__ = {
          build: BUILD,
          ledger: () => readStore(LEDGER_KEY, null),
          sessions: () => readStore(SESSION_KEY, null),
          sample: (sessionId) => reader.sample(sessionId),
          audio: () => audioEngine.status(),
        };
        window.__DSH_EXV_FN_AUDIO__ = {
          status: () => audioEngine.status(),
          preview: (id) => audioEngine.request(id || 'deduct'),
          preload: () => audioEngine.preload(),
          /* 调试口：deduct 按新的扣款规则播一串（默认 ¥0.10 = 3 声 + 打嗝），
             force 默认打开，免得测试时被「扣款音效关闭」挡住。 */
          deduct: (delta, force) => audioEngine.playDeduct(delta === undefined ? 0.1 : delta, force !== false),
          recharge: () => audioEngine.playRecharge(),
          audition: (id) => audioEngine.request(id || 'deduct', true),
          auditionDeduct: () => audioEngine.auditionDeduct(),
          count: (delta) => audioEngine.deductCount(delta),
        };

        /* 空闲时先把七段图集烤好，面板第一次打开不再现场画 */
        try {
          window.setTimeout(() => { try { sevenSprite(); } catch (error) { /* ignore */ } }, 900);
        } catch (error) { /* ignore */ }

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'dsh-exv-fn-session-spend',
          order: 20,
          inject: () => ({ sample: (sessionId) => reader.sample(sessionId) }),
        }, SessionSpendPill));
      },
    };
  },
});
