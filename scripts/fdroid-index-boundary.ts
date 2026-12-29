/** Remove the exact external Google Cast sender tag only in the F-Droid build. */
const CAST_SCRIPT = '<script defer src="https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1"></script>';
export const FDROID_INDEX_MARKER = '<meta name="sandbox-distribution" content="fdroid">';

export function transformFdroidIndex(html: string, fdroid: boolean): string {
  if (!fdroid) return html;
  if (html.split(CAST_SCRIPT).length !== 2 || html.includes(FDROID_INDEX_MARKER)) {
    throw new Error('Unexpected Cast sender markup; review the F-Droid boundary');
  }
  const safe = html.replace(CAST_SCRIPT, FDROID_INDEX_MARKER);
  if (/cast_sender\.js|gstatic\.com\/cv\/js\/sender/i.test(safe)) {
    throw new Error('F-Droid HTML still contains the Google Cast sender');
  }
  return safe;
}
