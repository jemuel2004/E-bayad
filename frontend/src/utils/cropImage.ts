import type { Area } from "react-easy-crop";

type CropOptions = {
  fileName?: string;
  outputSize?: number;
  /** Clip to a circle with transparent corners (PNG). */
  circular?: boolean;
};

/**
 * Draw the cropped region to a high-quality canvas and return a File.
 * Uses natural image pixels so quality stays sharp after zoom/pan.
 * When circular=true, corners are transparent (no white box).
 */
export async function getCroppedImageFile(
  imageSrc: string,
  crop: Area,
  options: CropOptions = {},
): Promise<File> {
  const { fileName = "cropped-logo.png", outputSize = 512, circular = true } = options;

  const image = await loadImage(imageSrc);
  const canvas = document.createElement("canvas");
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not create image canvas.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // Keep transparent background (critical for circle crop).
  ctx.clearRect(0, 0, outputSize, outputSize);

  if (circular) {
    ctx.beginPath();
    ctx.arc(outputSize / 2, outputSize / 2, outputSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
  }

  ctx.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    outputSize,
    outputSize,
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error("Could not export cropped image."));
      },
      "image/png",
      1,
    );
  });

  return new File([blob], fileName, { type: "image/png" });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.addEventListener("load", () => resolve(img));
    img.addEventListener("error", () => reject(new Error("Failed to load image.")));
    img.crossOrigin = "anonymous";
    img.src = src;
  });
}
