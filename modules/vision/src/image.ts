/**
 * Pictures for the vision board are downscaled on the device before they are
 * stored, so the database, the backup file and the sync stay light.
 */
export async function readImage(file: File, max = 1280, quality = 0.82): Promise<{ dataUrl: string; width: number; height: number }> {
  if (!file.type.startsWith("image/")) throw new Error("الملف ليس صورة");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("تعذّرت معالجة الصورة");
    g.fillStyle = "#ffffff"; // transparent PNGs would turn black in JPEG
    g.fillRect(0, 0, width, height);
    g.drawImage(img, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL("image/jpeg", quality), width, height };
  } catch (error) {
    throw error instanceof Error && error.message.startsWith("ت") ? error : new Error("تعذّرت قراءة الصورة — جرّب صورة أخرى (JPEG أو PNG)");
  } finally {
    URL.revokeObjectURL(url);
  }
}
