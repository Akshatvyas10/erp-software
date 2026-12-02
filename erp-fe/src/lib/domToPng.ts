import html2canvas from 'html2canvas';

/**
 * Pre-converts any <img> elements in the element into inline Base64 Data URLs.
 * This completely prevents browser cross-origin canvas security errors (CORS tainting).
 */
async function inlineImagesAsBase64(element: HTMLElement): Promise<void> {
  const images = Array.from(element.querySelectorAll('img'));
  await Promise.all(
    images.map(async (img) => {
      const src = img.getAttribute('src');
      if (!src || src.startsWith('data:')) return;

      try {
        const response = await fetch(src, { mode: 'cors' });
        const blob = await response.blob();
        await new Promise<void>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              img.setAttribute('src', reader.result);
            }
            resolve();
          };
          reader.onerror = () => resolve();
          reader.readAsDataURL(blob);
        });
      } catch (fetchErr) {
        // Fallback: continue even if one image cannot be fetched
        console.warn('Image could not be converted to data URL:', src, fetchErr);
      }
    })
  );
}

/**
 * High-definition DOM-to-PNG export using html2canvas with base64 image inlining.
 */
export async function exportNodeToPng(element: HTMLElement, scale: number = 3): Promise<string> {
  // Clone element so we can safely inline images and reset transforms without mutating UI
  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.transform = 'none';
  clone.style.margin = '0';
  clone.style.boxShadow = 'none';

  // Mount clone off-screen to calculate computed styles correctly
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '0';
  container.style.zIndex = '-1';
  container.appendChild(clone);
  document.body.appendChild(container);

  try {
    // 1. Convert all nested images to inline base64
    await inlineImagesAsBase64(clone);

    // 2. Render to canvas
    const canvas = await html2canvas(clone, {
      scale,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      imageTimeout: 10000,
    });

    return canvas.toDataURL('image/png', 1.0);
  } finally {
    document.body.removeChild(container);
  }
}

/**
 * Print or Save exact DOM card as PDF directly using the browser's native print engine
 * ensuring 100% pixel-perfect fidelity with images, custom fonts, borders and SVGs.
 */
export function printExactCardDocument(element: HTMLElement, title: string = 'Student_ID_Card') {
  const printWindow = window.open('', '_blank', 'width=800,height=600');
  if (!printWindow) {
    window.print();
    return;
  }

  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((el) => el.outerHTML)
    .join('\n');

  printWindow.document.open();
  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>${title}</title>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        ${styles}
        <style>
          @page {
            size: 85.6mm 54mm;
            margin: 0;
          }
          html, body {
            margin: 0;
            padding: 0;
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            background: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #print-root {
            display: flex;
            align-items: center;
            justify-content: center;
            transform: none !important;
          }
          [data-printable-document="true"] {
            box-shadow: none !important;
            border: none !important;
          }
        </style>
      </head>
      <body>
        <div id="print-root">
          ${element.outerHTML}
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.focus();
              window.print();
              window.close();
            }, 300);
          };
        </script>
      </body>
    </html>
  `);
  printWindow.document.close();
}
