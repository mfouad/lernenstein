// Starts loading YouTube's official IFrame Player API before a player is on the
// page, so the video doesn't wait for it. react-youtube uses the API that is
// already there; if this one is still loading, YouTube's script ignores the second.
let started = false;

export function preloadYouTube() {
  if (started) return;
  started = true;
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.async = true;
  script.onerror = () => { script.remove(); started = false; }; // the player tries again itself
  document.head.append(script);
}
