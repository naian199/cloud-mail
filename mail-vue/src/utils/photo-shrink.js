import Compressor from 'compressorjs';

// Phone photos are far larger than a chat needs. Only JPEG: screenshots, stickers and animations
// stay as they are. Anything that fails or would not get smaller is sent unchanged.
export function shrinkPhoto(file) {
  if (file.type !== 'image/jpeg' || file.size <= 300 * 1024) return Promise.resolve(file);
  return new Promise((resolve) => {
    new Compressor(file, {
      maxWidth: 2048,
      maxHeight: 2048,
      quality: 0.8,
      success: (result) => resolve(result.size < file.size ? new File([result], file.name, { type: 'image/jpeg' }) : file),
      error: () => resolve(file)
    });
  });
}
