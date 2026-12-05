'use client';

import React, { useEffect, useRef, Suspense } from 'react';
import Script from 'next/script';
import { usePathname, useSearchParams } from 'next/navigation';
import { trackPageView, flushQueuedMetaEvents, META_PIXEL_ID } from '@/lib/meta-pixel';

function MetaPixelPageViewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastTrackedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!META_PIXEL_ID) return;
    if (pathname?.startsWith('/admin')) return;

    const query = searchParams?.toString();
    const urlKey = query ? `${pathname}?${query}` : pathname || '';

    if (lastTrackedUrlRef.current === urlKey) return;
    lastTrackedUrlRef.current = urlKey;

    trackPageView();
  }, [pathname, searchParams]);

  return null;
}

export default function MetaPixel() {
  const pathname = usePathname();

  useEffect(() => {
    flushQueuedMetaEvents();
    const handleReady = () => flushQueuedMetaEvents();
    window.addEventListener('meta-pixel-ready', handleReady);
    return () => window.removeEventListener('meta-pixel-ready', handleReady);
  }, []);

  if (!META_PIXEL_ID || pathname?.startsWith('/admin')) {
    return null;
  }

  return (
    <>
      <Script
        id="meta-pixel-init"
        strategy="afterInteractive"
        onReady={flushQueuedMetaEvents}
        dangerouslySetInnerHTML={{
          __html: `
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('set', 'autoConfig', false, '${META_PIXEL_ID}');
            fbq('init', '${META_PIXEL_ID}');
            window.dispatchEvent(new Event('meta-pixel-ready'));
          `,
        }}
      />
      <noscript>
        <img
          height="1"
          width="1"
          style={{ display: 'none' }}
          src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`}
          alt=""
        />
      </noscript>
      <Suspense fallback={null}>
        <MetaPixelPageViewTracker />
      </Suspense>
    </>
  );
}
