import { useCallback, useEffect, useRef, useState } from 'react';

function cameraMessage(error) {
  if (!window.isSecureContext) return 'Open this page over HTTPS or localhost to use the camera.';
  if (error.name === 'NotAllowedError') return 'Allow camera access in your browser settings or upload a photo.';
  if (error.name === 'NotReadableError') return 'Close other apps using the camera and try again.';
  return 'Camera unavailable. Check your device or upload a photo instead.';
}

export function TryOnCamera({ onCapture, onClose }) {
  const videoRef = useRef(null);
  const [device, setDevice] = useState('');
  const [nextDevice, setNextDevice] = useState('');
  const [ready, setReady] = useState(false);
  const [seconds, setSeconds] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const video = videoRef.current;
    let stream;
    let closed = false;

    function stop() {
      closed = true;
      stream?.getTracks().forEach(track => track.stop());
      if (video.srcObject === stream) video.srcObject = null;
    }

    function fail(message) {
      if (closed) return;
      stop();
      setReady(false);
      setSeconds(null);
      setError(message);
    }

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            ...(device ? { deviceId: { exact: device } } : { facingMode: { ideal: 'user' } }),
            width: { ideal: 1280 }, height: { ideal: 720 },
          },
        });
        // Permission can arrive after the user has closed the camera.
        if (closed) return stop();
        const [track] = stream.getVideoTracks();
        track.onended = () => fail('Camera disconnected. Close the camera and try again.');
        video.srcObject = stream;
        await video.play();
        if (closed) return;
        setReady(true);
        const activeId = track.getSettings?.().deviceId;
        if (activeId && navigator.mediaDevices.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
          const cameras = devices.filter(item => item.kind === 'videoinput' && item.deviceId);
          const index = cameras.findIndex(item => item.deviceId === activeId);
          if (!closed && cameras.length > 1 && index >= 0) {
            setNextDevice(cameras[(index + 1) % cameras.length].deviceId);
          }
        }
      } catch (err) {
        fail(cameraMessage(err));
      }
    }

    function pauseWhenHidden() {
      if (document.hidden) fail('Camera paused. Close and reopen it to resume.');
    }
    document.addEventListener('visibilitychange', pauseWhenHidden);
    start();
    return () => {
      document.removeEventListener('visibilitychange', pauseWhenHidden);
      stop();
    };
  }, [device]);

  const capture = useCallback(() => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight || video.readyState < 2) {
      setSeconds(null);
      return;
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    onCapture(canvas.toDataURL('image/jpeg', 0.9));
  }, [onCapture]);

  useEffect(() => {
    if (seconds === null || !ready) return;
    const timer = window.setTimeout(() => {
      if (seconds === 1) capture();
      else setSeconds(seconds - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [seconds, ready, capture]);

  function switchCamera() {
    setReady(false);
    setDevice(nextDevice);
    setNextDevice('');
  }

  return (
    <div className="mb-3">
      <div className="tryon-camera" hidden={!!error}>
        <video ref={videoRef} muted playsInline autoPlay aria-label="Live camera preview" />
        {!ready && <span role="status">Waiting for camera access…</span>}
        {seconds !== null && <strong role="timer" aria-live="polite">{seconds}</strong>}
      </div>
      {error && <div className="tryon-note tryon-note--warning" role="alert">{error}</div>}
      <div className="tryon-photo-actions mt-2">
        {ready && (seconds === null ? (
          <>
            <button type="button" className="tryon-generate-btn" onClick={capture}>Take Photo</button>
            <button type="button" onClick={() => setSeconds(5)}>5s Timer</button>
            {nextDevice && <button type="button" onClick={switchCamera}>Switch Camera</button>}
          </>
        ) : (
          <button type="button" onClick={() => setSeconds(null)}>Cancel Timer</button>
        ))}
        <button type="button" onClick={onClose}>Close Camera</button>
      </div>
    </div>
  );
}
