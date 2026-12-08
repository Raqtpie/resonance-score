import { toPng } from 'html-to-image';

/**
 * Export a timeline container (or full dual-timeline board) as a crisp 2x PNG.
 * All avatars & element icons are served locally from /public, avoiding CORS tainting.
 */
export async function exportElementAsPng(
  element: HTMLElement,
  filename: string
): Promise<void> {
  // Temporarily expand horizontal scroll containers if needed so clipped timelines export in full
  const scrollers = Array.from(
    element.querySelectorAll<HTMLElement>('[data-export-scroll]')
  );
  const originalStyles = scrollers.map((el) => ({
    el,
    overflow: el.style.overflow,
    width: el.style.width,
    maxWidth: el.style.maxWidth,
  }));

  const prevWidth = element.style.width;
  const prevMaxWidth = element.style.maxWidth;

  try {
    let maxNeededWidth = element.scrollWidth;
    for (const sc of scrollers) {
      const needed = sc.scrollWidth + 200; // account for sticky lane header
      if (needed > maxNeededWidth) maxNeededWidth = needed;
      sc.style.overflow = 'visible';
    }

    if (maxNeededWidth > element.clientWidth) {
      element.style.width = `${maxNeededWidth}px`;
      element.style.maxWidth = 'none';
    }

    // Wait a frame for layout reflow
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const dataUrl = await toPng(element, {
      pixelRatio: 2,
      backgroundColor: '#090c12',
      cacheBust: false,
      filter: (node) => {
        if (node instanceof HTMLElement && node.dataset.exportIgnore === 'true') {
          return false;
        }
        return true;
      },
    });

    const link = document.createElement('a');
    link.download = `${filename}.png`;
    link.href = dataUrl;
    link.click();
  } finally {
    element.style.width = prevWidth;
    element.style.maxWidth = prevMaxWidth;
    for (const item of originalStyles) {
      item.el.style.overflow = item.overflow;
      item.el.style.width = item.width;
      item.el.style.maxWidth = item.maxWidth;
    }
  }
}
