/* ملاذ الروح — ملف الإعداد الوحيد
 *
 * كل حاجة في التطبيق بتقرا من هنا: مفاتيح فايربيز، وأسماء المجموعات،
 * وحد أقصى طول التعليق. مش محتاج تغيّر أي حاجة في أي ملف تاني.
 */
window.MALATH_CONFIG = {
  firebase: {
    apiKey: "AIzaSyDgvQVtVaNsRwAe1xfpWj2qikwGI6bKHAQ",
    authDomain: "malath-al-rooh.firebaseapp.com",
    projectId: "malath-al-rooh",
    storageBucket: "malath-al-rooh.firebasestorage.app",
    messagingSenderId: "564640342624",
    appId: "1:564640342624:web:9551fc5dcfd25612dcd905"
  },

  /* الشكل اللي قواعد الأمان مبنية عليه */
  postsCollection: 'posts',
  likesSub: 'likes',
  commentsSub: 'comments',

  /* طول التعليق: من ١ لـ ١٠٠٠ حرف (زي قواعد الأمان) */
  maxCommentLength: 1000,

  /* الكاتبة: بصمة SHA-256 لبريدها (مش البريد نفسه) — الحساب الوحيد المسموح له بالنشر */
  authorEmailHash: '9487320d3a52d160f4bb907f7c60767ac24dcab589a5ad08ca5ce71203cd86d5',
  maxTitleLength: 120,
  maxBodyLength: 20000
};
