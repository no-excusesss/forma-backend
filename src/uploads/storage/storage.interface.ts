export type StoredImage = { key: string; url: string };

// Replace this provider to use S3/Cloudinary without changing marketplace services.
export abstract class ImageStorage {
  abstract save(image: Buffer): Promise<StoredImage>;
  abstract remove(key: string): Promise<void>;
}
