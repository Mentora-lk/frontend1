export function courseImage({ image, title }: { image?: string | null; title?: string | null }) {
  if (image && !image.startsWith("blob:")) {
    if (/^https?:\/\//i.test(image) || image.startsWith("/")) return image;
    return `/images/courses/${image}`;
  }

  const name = title?.toLowerCase() || "";
  if (name.includes("physics")) return "/images/courses/class1.jpg";
  if (name.includes("ict")) return "/images/courses/class2.jpg";
  if (name.includes("science") || name.includes("web")) return "/images/courses/class3.jpg";
  return "/images/courses/class4.jpg";
}
