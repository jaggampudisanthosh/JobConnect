export const sendBinaryAsset = (res, { buffer, contentType, fileName, inline = true }) => {
  const safeName = String(fileName || 'document').replace(/["\r\n]/g, '');
  res.setHeader('Content-Type', contentType || 'application/octet-stream');
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`,
  );
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).send(buffer);
};
