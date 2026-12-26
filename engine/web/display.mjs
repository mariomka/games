// Use the short screen side, not the current viewport. Turning the phone and
// hiding browser bars must not change the texture and pipeline formats.
export function isPhone(points, width, height) {
    return points > 0 && Math.min(width, height) <= 600;
}

export function drawingSize(width, height, density, limit, phone) {
    const pixels = phone ? 900000 : 5000000;
    const scale = Math.min(phone ? 1.5 : density, density,
        Math.sqrt(pixels / Math.max(1, width * height)), limit / Math.max(width, height, 1));
    return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}
