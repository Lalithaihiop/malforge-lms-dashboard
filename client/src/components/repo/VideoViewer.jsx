export default function VideoViewer({ src, filename }) {
  return (
    <div className="repo-video-viewer">
      <video
        className="repo-video-player"
        controls
        controlsList="nodownload noremoteplayback"
        disablePictureInPicture
        preload="metadata"
        src={src}
        aria-label={`Play ${filename}`}
        onContextMenu={event => event.preventDefault()}
        onDragStart={event => event.preventDefault()}
      >
        Your browser does not support video playback.
      </video>
      <div className="repo-video-filename">{filename}</div>
    </div>
  );
}
