const CLOUD_NAME =
  process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || "jrfrokt7";

export const getCloudinaryUrl = (
  publicId: string,
  width?: number,
  height?: number,
) => {
  if (!publicId) return null;

  if (publicId.startsWith("http")) return publicId;

  let transformations = "q_auto,f_auto";

  if (width) transformations += `,w_${width}`;
  if (height) transformations += `,h_${height}`;

  return `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/${transformations}/${publicId}`;
};
