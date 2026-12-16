/* ملاذ الروح — تطبيق كتابات شرين شوقي عامر */
(function () {
  'use strict';

  var CFG = window.MALATH_CONFIG || {};
  var POSTS = CFG.postsCollection || 'posts';
  var LIKES = CFG.likesSub || 'likes';
  var COMMENTS = CFG.commentsSub || 'comments';
  var MAX_COMMENT = CFG.maxCommentLength || 1000;

  var TEXTS = (window.TEXTS || []).slice();

  var root = document.getElementById('root');
  var tabbar = document.getElementById('tabbar');

  /* ---------------- helpers ---------------- */

  var AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function ar(n) { return String(n).replace(/[0-9]/g, function (d) { return AR[+d]; }); }

  function esc(v) {
    return String(v === undefined || v === null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtDate(iso) {
    if (!iso) return '';
    var p = String(iso).split('-');
    if (p.length < 3) return '';
    return ar(+p[2]) + ' ' + MONTHS[+p[1] - 1] + ' ' + ar(p[0]);
  }

  function readMinutes(body) {
    var words = body.trim().split(/\s+/).length;
    return Math.max(1, Math.round(words / 170));
  }

  function firstLines(body, chars, title) {
    var src = body.trim();
    if (title) {
      var first = src.split('\n')[0].trim();
      if (first === String(title).trim()) src = src.slice(first.length).trim();
    }
    var flat = src.replace(/\n+/g, ' ').trim();
    if (flat.length <= chars) return flat;
    var cut = flat.slice(0, chars);
    var sp = cut.lastIndexOf(' ');
    return (sp > chars * 0.6 ? cut.slice(0, sp) : cut).trim() + '…';
  }

  function byId(id) {
    for (var i = 0; i < TEXTS.length; i++) if (TEXTS[i].id === id) return TEXTS[i];
    return null;
  }

  function relTime(ts) {
    var diff = Math.floor((Date.now() - ts) / 1000);
    if (diff < 60) return 'الآن';
    if (diff < 3600) {
      var m = Math.floor(diff / 60);
      return 'قبل ' + ar(m) + (m === 1 ? ' دقيقة' : m === 2 ? ' دقيقتين' : m < 11 ? ' دقايق' : ' دقيقة');
    }
    if (diff < 86400) {
      var h = Math.floor(diff / 3600);
      return 'قبل ' + ar(h) + (h === 1 ? ' ساعة' : h === 2 ? ' ساعتين' : h < 11 ? ' ساعات' : ' ساعة');
    }
    if (diff < 604800) {
      var d = Math.floor(diff / 86400);
      return 'قبل ' + ar(d) + (d === 1 ? ' يوم' : d === 2 ? ' يومين' : d < 11 ? ' أيام' : ' يوم');
    }
    var dt = new Date(ts);
    return ar(dt.getDate()) + ' ' + MONTHS[dt.getMonth()] + ' ' + ar(dt.getFullYear());
  }

  /* ---------------- firebase ---------------- */

  var cloud = { ready: false, db: null, uid: null, email: '', isAuthor: false };

  /* بصمة SHA-256 للنص (بتتستخدم لمقارنة بريد الكاتبة من غير ما البريد يبان في الكود) */
  function sha256Hex(str) {
    var data = new TextEncoder().encode(String(str || ''));
    if (window.crypto && window.crypto.subtle) {
      return window.crypto.subtle.digest('SHA-256', data).then(function (buf) {
        var b = new Uint8Array(buf), out = '';
        for (var i = 0; i < b.length; i++) out += ('0' + b[i].toString(16)).slice(-2);
        return out;
      });
    }
    return Promise.reject(new Error('no-crypto'));
  }
  var LOCAL_TEXTS = (window.TEXTS || []).slice();
  var social = {}; /* id -> {likes, mine, comments, loaded} */

  function loadScript(file) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = 'https://www.gstatic.com/firebasejs/10.12.2/' + file;
      s.onload = res;
      s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  function initFirebase() {
    if (!CFG.firebase || !CFG.firebase.projectId) return Promise.resolve(false);
    return loadScript('firebase-app-compat.js')
      .then(function () { return loadScript('firebase-auth-compat.js'); })
      .then(function () { return loadScript('firebase-firestore-compat.js'); })
      .then(function () {
        window.firebase.initializeApp(CFG.firebase);
        cloud.db = window.firebase.firestore();
        return new Promise(function (resolve, reject) {
          var settled = false;
          window.firebase.auth().onAuthStateChanged(function (user) {
            if (user) {
              cloud.uid = user.uid;
              cloud.email = user.email || '';
              var finish = function () {
                cloud.ready = true;
                if (!settled) { settled = true; resolve(true); }
                else { route(); }
              };
              if (!user.email) { cloud.isAuthor = false; finish(); return; }
              sha256Hex(user.email.toLowerCase()).then(function (h) {
                cloud.isAuthor = !!CFG.authorEmailHash && h === String(CFG.authorEmailHash).toLowerCase();
                finish();
              }).catch(function () { cloud.isAuthor = false; finish(); });
            } else if (!settled) {
              window.firebase.auth().signInAnonymously().catch(function (err) {
                console.warn('ملاذ الروح: تعذّر الدخول كزائر.', err);
                settled = true;
                reject(err);
              });
            } else {
              /* خرجت من حساب الكاتبة: نرجع زائر عادي */
              window.firebase.auth().signInAnonymously().catch(function () {});
            }
          });
        });
      })
      .catch(function (err) {
        console.warn('ملاذ الروح: مش قادر أوصل للخدمة.', err);
        return false;
      });
  }

  /* محتوى البوستات من فايربيز + النصوص المحلية اللي مش مرفوعة */
  function loadPosts() {
    if (!cloud.ready) return Promise.resolve(false);
    return cloud.db.collection(POSTS).get().then(function (snap) {
      var remote = [];
      snap.docs.forEach(function (d) {
        var v = d.data() || {};
        if (!v.body) return;
        remote.push({
          id: d.id,
          title: v.title || '',
          body: v.body,
          date: v.date || '',
          url: v.url || '',
          image: v.image || '',
          order: typeof v.order === 'number' ? v.order : 999
        });
      });
      var seen = {};
      remote.forEach(function (t) { seen[t.id] = true; });
      var locals = LOCAL_TEXTS.map(function (t, i) {
        return { id: String(t.id), title: t.title, body: t.body, date: t.date, url: t.url, image: t.image || '', order: i };
      }).filter(function (t) { return !seen[t.id]; });
      var merged = remote.concat(locals);
      merged.sort(function (a, b) {
        if (a.order !== b.order) return a.order - b.order;
        return a.date < b.date ? 1 : -1;
      });
      TEXTS = merged;
      return true;
    }).catch(function (err) {
      console.warn('ملاذ الروح: تعذّر تحميل النصوص من فايربيز.', err);
      return false;
    });
  }

  function postRef(id) { return cloud.db.collection(POSTS).doc(id); }

  function loadSocial(id) {
    if (!cloud.ready) return Promise.resolve(false);
    var ref = postRef(id);
    var opts = { source: 'server' };
    return Promise.all([
      ref.collection(LIKES).get(opts).catch(function () { return ref.collection(LIKES).get(); }),
      ref.collection(LIKES).doc(cloud.uid).get(opts).catch(function () { return ref.collection(LIKES).doc(cloud.uid).get(); }),
      ref.collection(COMMENTS).orderBy('createdAt', 'asc').get(opts).catch(function () { return ref.collection(COMMENTS).orderBy('createdAt', 'asc').get(); })
    ]).then(function (r) {
      social[id] = {
        likes: r[0].size,
        mine: r[1].exists,
        comments: r[2].docs.map(function (d) {
          var v = d.data() || {};
          var ms = v.createdAt && v.createdAt.toMillis ? v.createdAt.toMillis() : Date.now();
          return { name: v.name || 'قارئ', text: v.text || '', ts: ms };
        }),
        loaded: true
      };
      return true;
    }).catch(function (err) {
      console.warn('ملاذ الروح: تعذّر تحميل اللايكات والتعليقات.', err);
      return false;
    });
  }

  function toggleLike(id, on) {
    if (!cloud.ready) return Promise.resolve();
    var ref = postRef(id).collection(LIKES).doc(cloud.uid);
    var write = on
      ? ref.set({ uid: cloud.uid, createdAt: window.firebase.firestore.FieldValue.serverTimestamp() })
      : ref.delete();
    return write.then(function () { return loadSocial(id); }).catch(function (err) {
      console.warn('لايك', err);
    });
  }

  function addComment(id, name, text) {
    if (!cloud.ready) return Promise.resolve();
    var data = {
      uid: cloud.uid,
      text: text.slice(0, MAX_COMMENT),
      createdAt: window.firebase.firestore.FieldValue.serverTimestamp()
    };
    if (name) data.name = name.slice(0, 40);
    return postRef(id).collection(COMMENTS).add(data)
      .then(function () { return loadSocial(id); })
      .catch(function (err) { console.warn('تعليق', err); });
  }

  /* ---------------- publishing ---------------- */

  function authorLogin(email, password) {
    return window.firebase.auth().signInWithEmailAndPassword(email, password);
  }

  function authorLogout() {
    return window.firebase.auth().signOut();
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* الصورة الجاهزة للنشر: بيانات مضغوطة جوه التطبيق، بتترفع مع النص في نفس المستند */
  var writeImage = '';

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var max = 1200;
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          var scale = Math.min(1, max / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale));
          var ch = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement('canvas');
          canvas.width = cw; canvas.height = ch;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          var q = 0.82;
          var data = canvas.toDataURL('image/jpeg', q);
          while (data.length > 430000 && q > 0.42) {
            q -= 0.12;
            data = canvas.toDataURL('image/jpeg', q);
          }
          if (data.length > 430000) {
            var s2 = Math.min(1, 800 / Math.max(cw, ch));
            var c2 = document.createElement('canvas');
            c2.width = Math.max(1, Math.round(cw * s2));
            c2.height = Math.max(1, Math.round(ch * s2));
            c2.getContext('2d').drawImage(canvas, 0, 0, c2.width, c2.height);
            data = c2.toDataURL('image/jpeg', 0.6);
          }
          URL.revokeObjectURL(url);
          resolve(data);
        } catch (err) { URL.revokeObjectURL(url); reject(err); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }

  function setWriteImage(dataUrl) {
    writeImage = dataUrl || '';
    var pv = document.getElementById('wImagePv');
    var img = document.getElementById('wImagePvImg');
    if (!pv || !img) return;
    if (writeImage) { img.src = writeImage; pv.hidden = false; }
    else { img.removeAttribute('src'); pv.hidden = true; }
  }

  function publishPost(title, body, image) {
    var minOrder = 0;
    TEXTS.forEach(function (t) { if (typeof t.order === 'number' && t.order < minOrder) minOrder = t.order; });
    var data = {
      title: title,
      body: body,
      date: todayISO(),
      url: '',
      order: minOrder - 1,
      createdAt: window.firebase.firestore.FieldValue.serverTimestamp()
    };
    if (image) data.image = image;
    return cloud.db.collection(POSTS).add(data);
  }

  /* ---------------- icons ---------------- */

  var ICON = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10.5 12 4l8 6.5"/><path d="M6 9.8V20h12V9.8"/><path d="M10 20v-5h4v5"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10a2 2 0 0 1 2 2v13a1.6 1.6 0 0 0-1.6-1.6H4z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H14a2 2 0 0 0-2 2v13a1.6 1.6 0 0 1 1.6-1.6H20z"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-7.5-9.4A4.1 4.1 0 0 1 12 7.6a4.1 4.1 0 0 1 7.5 3C19.5 15.4 12 20 12 20z"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.4"/><path d="M12 7.8V12l2.9 1.8"/></svg>',
    comment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12.4c0 3.5-3.6 6.4-8 6.4a9.6 9.6 0 0 1-2.6-.35L5 20l1.1-3.2A6 6 0 0 1 4 12.4C4 8.9 7.6 6 12 6s8 2.9 8 6.4z"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>',
    pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 19.5l4.2-1 9.6-9.6a2 2 0 0 0 0-2.8l-1-1a2 2 0 0 0-2.8 0L4.9 14.7z"/><path d="M14.6 6.2 17.8 9.4"/></svg>',
    books: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 5.2A1.7 1.7 0 0 1 6.2 3.5h3.1A1.7 1.7 0 0 1 11 5.2v14.3a1.4 1.4 0 0 0-1.4-1.4H4.5z"/><path d="M19.5 5.2a1.7 1.7 0 0 0-1.7-1.7h-3.1A1.7 1.7 0 0 0 13 5.2v14.3a1.4 1.4 0 0 1 1.4-1.4h5.1z"/><path d="M8.2 7.2h1.2M8.2 10.2h1.2M15.6 7.2h1.2"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px;display:block"><path d="m14 6-6 6 6 6"/></svg>'
  };

  /* ---------------- views ---------------- */

  var TABS = [
    { key: 'home', href: '#/', label: 'الرئيسية', icon: ICON.home },
    { key: 'index', href: '#/index', label: 'الفهرس', icon: ICON.book },
    { key: 'books', href: '#/books', label: 'كتبي', icon: ICON.books },
    { key: 'write', href: '#/write', label: 'اكتبي', icon: ICON.pencil },
    { key: 'about', href: '#/about', label: 'عن ملاذ الروح', icon: ICON.heart }
  ];

  function renderTabs(active) {
    tabbar.innerHTML = TABS.map(function (t) {
      return '<a class="tab' + (t.key === active ? ' is-on' : '') + '" href="' + t.href + '">' + t.icon +
        '<span class="tab-label">' + t.label + '</span></a>';
    }).join('');
  }

  /* ---------------- كتبي ---------------- */

  function bookCard(b) {
    var paras = (b.blurb || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
    return '<article class="book">' +
      '<div class="book-cover"><img src="' + esc(b.cover) + '" alt="' + esc(b.alt || b.title) + '" loading="lazy"></div>' +
      '<div class="book-body">' +
        '<span class="book-badge ' + (b.state === 'now' ? 'is-now' : 'is-soon') + '">' + esc(b.stateLabel) + '</span>' +
        '<h2 class="book-title">' + esc(b.title) + '</h2>' +
        '<p class="book-kind">' + esc(b.kind) + '</p>' +
        '<p class="book-pub">' + esc(b.publisher) + '</p>' +
        '<p class="book-when">' + esc(b.when) + '</p>' +
        (b.credit ? '<p class="book-credit">' + esc(b.credit) + '</p>' : '') +
        '<div class="book-blurb">' + paras + '</div>' +
      '</div></article>';
  }

  function viewBooks() {
    var books = window.BOOKS || [];
    return '<div class="screen">' +
      '<div class="hero"><p class="hero-kicker">كتبي</p><h1 class="hero-title">كتب شرين شوقي عامر</h1>' +
      '<p class="hero-desc">كتاب صدر، وكتابان في الطريق إلى معرض القاهرة الدولي للكتاب.</p></div>' +
      (books.length ? books.map(bookCard).join('') : '<div class="empty">مفيش كتب لسه.</div>') +
      '</div>';
  }

  function cardMeta(t) {
    return '<div class="meta">' +
      '<span class="chip">' + ICON.clock + fmtDate(t.date) + '</span>' +
      '<span class="chip">' + readMinutes(t.body) + ' دقيقة قراءة</span>' +
      '</div>';
  }

  function cover(t, cls) {
    if (!t.image) return '';
    return '<div class="' + cls + '"><img src="' + esc(t.image) + '" alt="" loading="lazy" ' +
      'onload="if(this.naturalWidth/this.naturalHeight < 1.15) this.parentNode.classList.add(\'is-tall\')"></div>';
  }

  function emptyCover(t) {
    return '<div class="tcard-cover is-empty"><span>' + esc(firstLines(t.body, 90, t.title)) + '</span></div>';
  }

  function card(t) {
    return '<a class="tcard" href="#/text/' + t.id + '">' +
      (t.image ? cover(t, 'tcard-cover') : emptyCover(t)) +
      '<div class="tcard-body">' +
      '<h3 class="tcard-title">' + esc(t.title) + '</h3>' +
      '<p class="tcard-line">' + esc(firstLines(t.body, 120, t.title)) + '</p>' +
      cardMeta(t) + '</div></a>';
  }

  function viewHome() {
    if (!TEXTS.length) return '<div class="screen"><div class="empty">مفيش نصوص لسه.</div></div>';
    var latest = TEXTS[0];
    var rest = TEXTS.slice(1);
    return '<div class="screen">' +
      '<div class="hero">' +
        '<p class="hero-kicker">ملاذ الروح</p>' +
        '<h1 class="hero-title">هنا بيت الكتابة</h1>' +
        '<p class="hero-desc">كتابات شرين شوقي عامر، مجموعة في مكان هادي. اقرأ على راحتك، سيب قلبك، واكتب كلمة لو حبيت.</p>' +
        '<hr class="hero-rule">' +
      '</div>' +
      '<a class="featured" href="#/text/' + latest.id + '">' +
        cover(latest, 'featured-cover') +
        '<p class="featured-kicker">أحدث كتابة</p>' +
        '<h2 class="featured-title">' + esc(latest.title) + '</h2>' +
        '<p class="featured-line">' + esc(firstLines(latest.body, 150, latest.title)) + '</p>' +
        cardMeta(latest) +
      '</a>' +
      '<div class="section-head"><h2 class="section-title">كل الكتابات</h2><span class="section-count">' + TEXTS.length + ' نص</span></div>' +
      '<div class="list">' + rest.map(card).join('') + '</div>' +
      '</div>';
  }

  function viewIndex() {
    var q = state.search.trim();
    var list = TEXTS.filter(function (t) {
      if (!q) return true;
      return (t.title + ' ' + t.body).indexOf(q) !== -1;
    });
    return '<div class="screen">' +
      '<div class="hero"><p class="hero-kicker">الفهرس</p><h1 class="hero-title">كل النصوص</h1>' +
      '<p class="hero-desc">دوري باسم نص أو بكلمة من جواه.</p></div>' +
      '<div class="search">' + ICON.search + '<input id="q" type="search" placeholder="ابحث في الكتابات" value="' + esc(q) + '"></div>' +
      (list.length
        ? '<div class="section-head"><h2 class="section-title">' + (q ? 'النتايج' : 'الأحدث الأول') + '</h2><span class="section-count">' + list.length + ' نص</span></div><div class="list">' + list.map(card).join('') + '</div>'
        : '<div class="empty">مفيش نص فيه الكلمة دي. جرّب كلمة تانية.</div>') +
      '</div>';
  }

  function commentHTML(c) {
    return '<div class="citem">' +
      '<div class="cavatar">' + esc((c.name || 'ق').trim().charAt(0)) + '</div>' +
      '<div class="cbody"><p class="cname">' + esc(c.name) + '</p><p class="ctime">' + relTime(c.ts) + '</p>' +
      '<p class="ctext">' + esc(c.text) + '</p></div></div>';
  }

  function viewText(id) {
    var t = byId(id);
    if (!t) return '<div class="screen"><div class="empty">النص مش موجود.</div></div>';
    var s = social[id] || { likes: 0, mine: false, comments: [] };
    var paras = t.body.split(/\n{2,}/).map(function (p) {
      return '<p>' + p.split('\n').map(esc).join('<br>') + '</p>';
    }).join('');

    var socialHTML;
    if (!cloud.ready) {
      socialHTML = '<div class="notice">القراءة شغالة من غير نت، لكن اللايك والتعليق محتاجين اتصال.</div>';
    } else {
      socialHTML = '<div class="actions">' +
          '<button class="like-btn' + (s.mine ? ' is-on' : '') + '" data-action="like" data-id="' + t.id + '">' +
            ICON.heart + '<span class="like-count" id="likeCount">' + (s.likes ? s.likes : 'أعجبني') + '</span>' +
          '</button>' +
        '</div>' +
        '<section class="comments">' +
          '<div class="comments-head"><h2 class="comments-title">التعليقات</h2><span class="comments-count" id="cCount">' + (s.comments.length ? s.comments.length : '') + '</span></div>' +
          '<form class="cform" data-action="comment" data-id="' + t.id + '">' +
            '<input name="name" type="text" placeholder="اسمك (اختياري)" maxlength="40" value="' + esc(state.name) + '">' +
            '<textarea name="text" placeholder="اكتب تعليقك هنا…" maxlength="' + MAX_COMMENT + '"></textarea>' +
            '<div class="cform-foot"><span class="cform-hint">كلام من القلب، وباحترام.</span><button class="btn" type="submit">أرسل</button></div>' +
          '</form>' +
          '<div class="clist" id="clist">' + (s.comments.length ? s.comments.slice().sort(function (a, b) { return b.ts - a.ts; }).map(commentHTML).join('') : '') + '</div>' +
          (s.comments.length ? '' : '<div class="cnone" id="cnone">لسه مفيش تعليقات على النص ده. كون أول واحد يكتب.</div>') +
        '</section>';
    }

    return '<div class="screen">' +
      '<a class="back" href="#/">' + ICON.back + ' رجوع</a>' +
      '<h1 class="read-title">' + esc(t.title) + '</h1>' +
      '<div class="read-meta"><span class="chip">' + ICON.clock + fmtDate(t.date) + '</span><span class="chip">' + readMinutes(t.body) + ' دقيقة قراءة</span></div>' +
      cover(t, 'read-cover') +
      '<article class="read-body">' + paras + '</article>' +
      '<p class="read-end">✧</p>' +
      socialHTML +
      '</div>';
  }

  function viewAbout() {
    var about = byId('94698');
    var quote = about ? about.body.split(/\n/)[0] : '';
    return '<div class="screen">' +
      '<div class="hero"><p class="hero-kicker">عن التطبيق</p><h1 class="hero-title">ملاذ الروح</h1></div>' +
      (quote ? '<blockquote class="quote">' + esc(quote) + '</blockquote>' : '') +
      '<div class="about-block"><h2 class="about-title">إيه هو التطبيق ده</h2>' +
        '<p class="about-text">ملاذ الروح بيجمع كتابات شرين شوقي عامر في مكان واحد: خواطر، وحكايات، ونصوص من القلب. تقدر تقرأها على راحتك، وتضيف التطبيق على شاشة موبايلك، ويفتح معاك من غير نت بعد أول مرة.</p>' +
        '<p class="about-text">كل نص هنا منشور زي ما كتبته بالحرف، من غير أي تعديل.</p></div>' +
      '<div class="about-block"><h2 class="about-title">عن شرين</h2>' +
        '<p class="about-text">شرين شوقي عامر، كاتبة وأديبة مصرية، صاحبة كتاب «مرايا القلب» الصادر عن دار مرسال للنشر والتوزيع والترجمة. تكتب عن الأمومة والفقد والحب والحنين بلغة قريبة من القلب.</p></div>' +
      '<div class="about-block"><h2 class="about-title">تلاقي كتاباتها كمان على</h2>' +
        '<ul class="links">' +
          '<li><a href="https://www.adab.com/sherinamer" target="_blank" rel="noopener">أدب <span>كل النصوص</span></a></li>' +
          '<li><a href="https://mirdad.app/authors/370266/" target="_blank" rel="noopener">مرداد <span>صفحة الكاتبة</span></a></li>' +
          '<li><a href="https://sherinamer.blogspot.com/" target="_blank" rel="noopener">مدونة سيدة الحكايات <span>بلوجر</span></a></li>' +
          '<li><a href="https://whatsapp.com/channel/0029VbBP1BP9mrGUdPaKUG1b" target="_blank" rel="noopener">قناة شخبطة مشاعر <span>واتساب</span></a></li>' +
        '</ul></div>' +
      '</div>';
  }

  function viewWrite() {
    if (!cloud.ready) {
      return '<div class="screen"><div class="hero"><p class="hero-kicker">اكتبي</p><h1 class="hero-title">مساحة الكتابة</h1></div>' +
        '<div class="notice">الكتابة محتاجة اتصال بالنت.</div></div>';
    }
    if (!cloud.isAuthor) {
      return '<div class="screen">' +
        '<div class="hero"><p class="hero-kicker">اكتبي</p><h1 class="hero-title">مساحة شرين</h1>' +
        '<p class="hero-desc">المساحة دي للنشر باسم شرين شوقي عامر بس. لو إنتي هي، سجّلي دخول.</p></div>' +
        '<form class="authform" data-action="login">' +
          '<input name="email" type="email" placeholder="البريد الإلكتروني" autocomplete="username" autocapitalize="none">' +
          '<input name="password" type="password" placeholder="الباسوورد" autocomplete="current-password">' +
          '<button class="btn" type="submit">دخول</button>' +
          '<p class="cform-hint" id="authMsg"></p>' +
        '</form></div>';
    }
    return '<div class="screen">' +
      '<div class="hero"><p class="hero-kicker">اكتبي</p><h1 class="hero-title">حاجة جديدة</h1>' +
      '<p class="hero-desc">اكتبي العنوان والنص، شوفي المعاينة، ولما تطمني اضغطي «انشر».</p></div>' +
      '<form class="wform" data-action="publish">' +
        '<input name="title" type="text" placeholder="العنوان" maxlength="' + (CFG.maxTitleLength || 120) + '">' +
        '<textarea name="body" placeholder="اكتبي هنا…" maxlength="' + (CFG.maxBodyLength || 20000) + '"></textarea>' +
        '<div class="wimage">' +
          '<input id="wFile" type="file" accept="image/*" hidden>' +
          '<button class="btn ghost" type="button" data-action="pick-image">اختاري صورة (اختياري)</button>' +
          '<div class="wimage-pv" id="wImagePv"' + (writeImage ? '' : ' hidden') + '>' +
            '<img id="wImagePvImg"' + (writeImage ? ' src="' + writeImage + '"' : '') + ' alt="">' +
            '<button class="linkbtn" type="button" data-action="clear-image">شيل الصورة</button>' +
          '</div>' +
          '<p class="cform-hint" id="wImgMsg"></p>' +
        '</div>' +
        '<div class="wfoot">' +
          '<button class="btn ghost" type="button" data-action="preview">معاينة</button>' +
          '<button class="btn" type="submit">انشر</button>' +
        '</div>' +
        '<p class="cform-hint" id="wMsg"></p>' +
      '</form>' +
      '<div id="preview"></div>' +
      '<p class="wlogout"><button class="linkbtn" type="button" data-action="logout">خروج من حساب الكاتبة</button></p>' +
      '</div>';
  }

  function doPreview() {
    var form = document.querySelector('.wform');
    var box = document.getElementById('preview');
    if (!form || !box) return;
    var title = (form.querySelector('input[name="title"]').value || '').trim();
    var body = (form.querySelector('textarea[name="body"]').value || '').trim();
    if (!title && !body) { box.innerHTML = ''; return; }
    var paras = body.split(/\n{2,}/).map(function (t) {
      return '<p>' + t.split('\n').map(esc).join('<br>') + '</p>';
    }).join('');
    var coverHTML = writeImage ? '<div class="read-cover"><img src="' + writeImage + '" alt=""></div>' : '';
    box.innerHTML = '<div class="pv"><p class="pv-kicker">معاينة</p>' +
      '<h2 class="read-title">' + esc(title || 'من غير عنوان') + '</h2>' +
      coverHTML +
      '<article class="read-body">' + paras + '</article></div>';
    box.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  /* ---------------- router ---------------- */

  var state = { search: '', name: (function () { try { return localStorage.getItem('malath.v1.name') || ''; } catch (e) { return ''; } })() };

  function route() {
    var hash = location.hash.replace(/^#/, '') || '/';
    var m;
    if ((m = hash.match(/^\/text\/([\w-]+)/))) {
      root.innerHTML = viewText(m[1]);
      renderTabs('home');
      if (cloud.ready && !(social[m[1]] && social[m[1]].loaded)) {
        loadSocial(m[1]).then(function () { if (location.hash.indexOf(m[1]) !== -1) root.innerHTML = viewText(m[1]); });
      }
      return;
    }
    if (hash.indexOf('/index') === 0) { root.innerHTML = viewIndex(); renderTabs('index'); return; }
    if (hash.indexOf('/books') === 0) { root.innerHTML = viewBooks(); renderTabs('books'); return; }
    if (hash.indexOf('/write') === 0) { root.innerHTML = viewWrite(); renderTabs('write'); return; }
    if (hash.indexOf('/about') === 0) { root.innerHTML = viewAbout(); renderTabs('about'); return; }
    root.innerHTML = viewHome();
    renderTabs('home');
  }

  /* ---------------- events ---------------- */

  root.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('[data-action="preview"]')) { doPreview(); return; }
    if (e.target.closest('[data-action="logout"]')) { authorLogout(); return; }
    if (e.target.closest('[data-action="pick-image"]')) {
      var picker = document.getElementById('wFile');
      if (picker) picker.click();
      return;
    }
    if (e.target.closest('[data-action="clear-image"]')) { setWriteImage(''); return; }
    var btn = e.target.closest('[data-action="like"]');
    if (!btn || btn.disabled) return;
    var id = btn.getAttribute('data-id');
    var s = social[id] || (social[id] = { likes: 0, mine: false, comments: [], loaded: true });
    s.mine = !s.mine;
    s.likes = Math.max(0, s.likes + (s.mine ? 1 : -1));
    btn.classList.toggle('is-on', s.mine);
    var lc = document.getElementById('likeCount');
    if (lc) lc.textContent = s.likes ? s.likes : 'أعجبني';
    toggleLike(id, s.mine).then(function () {
      var now = social[id];
      if (!now) return;
      btn.classList.toggle('is-on', now.mine);
      if (lc) lc.textContent = now.likes ? now.likes : 'أعجبني';
    });
  });

  root.addEventListener('submit', function (e) {
    if (!e.target.closest) return;

    var login = e.target.closest('[data-action="login"]');
    if (login) {
      e.preventDefault();
      var msg = document.getElementById('authMsg');
      var email = (login.querySelector('input[name="email"]').value || '').trim();
      var pass = login.querySelector('input[name="password"]').value || '';
      var lbtn = login.querySelector('button');
      if (lbtn) { lbtn.disabled = true; lbtn.textContent = 'بيدخل…'; }
      if (msg) msg.textContent = '';
      authorLogin(email, pass).catch(function (err) {
        if (lbtn) { lbtn.disabled = false; lbtn.textContent = 'دخول'; }
        if (msg) msg.textContent = 'البريد أو الباسوورد مش مظبوطين.';
        console.warn('دخول', err && err.code);
      });
      return;
    }

    var pub = e.target.closest('[data-action="publish"]');
    if (pub) {
      e.preventDefault();
      var titleEl = pub.querySelector('input[name="title"]');
      var bodyEl = pub.querySelector('textarea[name="body"]');
      var title = (titleEl.value || '').trim();
      var body = (bodyEl.value || '').trim();
      var wmsg = document.getElementById('wMsg');
      var pbtn = pub.querySelector('button[type="submit"]');
      if (!title) { if (wmsg) wmsg.textContent = 'محتاج عنوان.'; titleEl.focus(); return; }
      if (!body) { if (wmsg) wmsg.textContent = 'محتاج نص.'; bodyEl.focus(); return; }
      if (pbtn) { pbtn.disabled = true; pbtn.textContent = 'بيتنشر…'; }
      publishPost(title, body, writeImage).then(function (ref) {
        setWriteImage('');
        return loadPosts().then(function () { location.hash = '#/text/' + ref.id; });
      }).catch(function (err) {
        if (pbtn) { pbtn.disabled = false; pbtn.textContent = 'انشر'; }
        if (wmsg) wmsg.textContent = 'النشر مش نافع دلوقتي. جرّبي تاني.';
        console.warn('نشر', err && err.code);
      });
      return;
    }

    var form = e.target.closest('[data-action="comment"]');
    if (!form) return;
    e.preventDefault();
    var id = form.getAttribute('data-id');
    var name = (form.querySelector('input[name="name"]').value || '').trim();
    var box = form.querySelector('textarea[name="text"]');
    var text = (box.value || '').trim();
    if (!text) return;
    if (name) { state.name = name; try { localStorage.setItem('malath.v1.name', name); } catch (err) {} }
    var btn = form.querySelector('button');
    if (btn) { btn.disabled = true; btn.textContent = 'بيتبعت…'; }
    box.value = '';
    addComment(id, name, text).then(function () {
      if (location.hash.indexOf(id) !== -1) root.innerHTML = viewText(id);
    });
  });

  root.addEventListener('change', function (e) {
    if (!e.target || e.target.id !== 'wFile') return;
    var file = e.target.files && e.target.files[0];
    var msg = document.getElementById('wImgMsg');
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      if (msg) msg.textContent = 'الملف ده مش صورة.';
      return;
    }
    if (msg) msg.textContent = 'بنجهز الصورة…';
    compressImage(file).then(function (data) {
      setWriteImage(data);
      if (msg) msg.textContent = '';
    }).catch(function () {
      if (msg) msg.textContent = 'مش قادر أقرا الصورة دي. جرّبي صورة تانية.';
    });
    e.target.value = '';
  });

  root.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'q') {
      state.search = e.target.value;
      var pos = e.target.selectionStart;
      root.innerHTML = viewIndex();
      var again = document.getElementById('q');
      if (again) {
        again.focus();
        try { again.setSelectionRange(pos, pos); } catch (err) {}
      }
    }
  });

  window.addEventListener('hashchange', function () {
    route();
    var body = document.querySelector('.appbody');
    if (body) body.scrollTop = 0;
  });

  /* ---------------- start ---------------- */

  route();
  initFirebase().then(function (ok) {
    if (!ok) return;
    return loadPosts().then(function () { route(); });
  });
})();
