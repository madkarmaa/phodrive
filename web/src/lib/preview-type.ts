export type PreviewKind = 'image' | 'video' | 'audio' | 'pdf' | 'text';

const MEDIA_TYPES: Record<string, `${'image' | 'video' | 'audio'}/${string}` | 'application/pdf'> =
    {
        // SVG is left out: opened in its own tab, it could run scripts as this site.
        avif: 'image/avif',
        bmp: 'image/bmp',
        gif: 'image/gif',
        ico: 'image/x-icon',
        jpeg: 'image/jpeg',
        jpg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
        m4v: 'video/mp4',
        mov: 'video/mp4',
        mp4: 'video/mp4',
        ogv: 'video/ogg',
        webm: 'video/webm',
        aac: 'audio/aac',
        flac: 'audio/flac',
        m4a: 'audio/mp4',
        mp3: 'audio/mpeg',
        ogg: 'audio/ogg',
        opus: 'audio/ogg',
        wav: 'audio/wav',
        pdf: 'application/pdf'
    };
const TEXT_EXTENSIONS = new Set(
    'txt md csv tsv log json xml yaml yml toml ini conf html css js ts jsx tsx svelte py rs go java kt c h cpp hpp cs php rb sh ps1 sql'.split(
        ' '
    )
);

/** How a file can be shown, judged by its name because stored files carry no type. */
export function previewType(name: string): { kind: PreviewKind; mime: string } | null {
    if (!name.includes('.')) return null;

    const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
    // Always plain text, so a web page is shown as its source and never runs.
    if (TEXT_EXTENSIONS.has(extension)) return { kind: 'text', mime: 'text/plain' };

    const mime = Object.hasOwn(MEDIA_TYPES, extension) ? MEDIA_TYPES[extension] : undefined;
    if (!mime) return null;
    if (mime === 'application/pdf')
        // Some phone browsers cannot show a PDF inside a page.
        return navigator.pdfViewerEnabled === false ? null : { kind: 'pdf', mime };

    return { kind: mime.split('/')[0] as 'image' | 'video' | 'audio', mime };
}
