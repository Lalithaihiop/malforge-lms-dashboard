# Repository videos on Oracle Cloud

1. In Oracle Cloud Object Storage, create a private Standard bucket in your home region. Use a dedicated bucket with versioning off to avoid retaining replaced videos. Configure lifecycle cleanup for abandoned multipart uploads.
2. Give a dedicated OCI user permission to manage objects only in this bucket. Generate a Customer Secret Key for the user and save its access key and secret securely. See [Oracle S3 compatibility setup](https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/s3compatibleapi.htm).
3. Copy the video settings from server/.env.example into server/.env or set them in the server environment. Use the region identifier (for example ap-mumbai-1), Object Storage namespace, bucket name, access key ID and secret. Set REPO_VIDEO_STORAGE=oci. Keep these values out of the frontend and source control. Database credentials cannot be used here.
4. From server run npm ci and node check_oracle_video.js. The check writes a unique six-byte test object, reads a range and deletes it. Restart the backend. Allow PUT requests up to 5 GiB and sufficient upload time through any proxy. OCI mode sets the Node server request timeout to two hours for all routes.
5. Upload a video from the admin repository toolbar. Test playback and seeking with an enrolled account. Prefer MP4 with H.264 video and AAC audio. The player uses browser codecs and does not transcode.

Existing local videos stay local. To move one, upload the original again at the same repository path after enabling OCI. Keep a backup. Switching back to local affects new uploads only. Keep the OCI settings available for existing cloud files and do not change the bucket without copying their objects.

Monitor total usage across all buckets. The app limits each OCI video to 5 GiB but does not enforce the tenancy quota. Allow room for both copies during replacement. [Oracle Always Free limits](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) describe the shared 20 GB allowance and trial expiry rules.
