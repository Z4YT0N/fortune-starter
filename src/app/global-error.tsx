'use client';

/** The last resort: the layout itself failed, so there are no styles and no translations here. */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang='ar' dir='rtl'>
      <body style={{ fontFamily: 'Tahoma, sans-serif', textAlign: 'center', padding: '20vh 24px' }}>
        <h1 style={{ fontSize: 20 }}>تعذر فتح الصفحة</h1>
        <p>حدث خطأ غير متوقع. حاول مرة أخرى.</p>
        <p dir='ltr'>Something went wrong. Please try again.</p>
        <button type='button' onClick={reset}>
          إعادة المحاولة
        </button>
      </body>
    </html>
  );
}
