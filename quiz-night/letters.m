// Use the same rounded system faces, paragraph layout and wrapping as engine/mac/host.m.
// Ask AppKit about actual glyphs and line breaks rather than guessing from a character count.
#import <AppKit/AppKit.h>
#import <CoreText/CoreText.h>

static NSFont *faceFor(uint32_t face, CGFloat size) {
    NSFont *base = [NSFont systemFontOfSize:size weight:face == 1 ? NSFontWeightHeavy : NSFontWeightSemibold];
    NSFontDescriptor *rounded = [base.fontDescriptor fontDescriptorWithDesign:NSFontDescriptorSystemDesignRounded];
    return [NSFont fontWithDescriptor:rounded size:size] ?: base;
}

static NSString *decoded(const uint8_t *bytes, size_t count) {
    return [[NSString alloc] initWithBytes:bytes length:count encoding:NSUTF8StringEncoding];
}

uint32_t quiz_has_glyphs(const uint8_t *bytes, size_t count, uint32_t face) {
    @autoreleasepool {
        NSString *text = decoded(bytes, count);
        if (!text.length) return 0;
        NSMutableData *characters = [NSMutableData dataWithLength:text.length * sizeof(unichar)];
        NSMutableData *glyphs = [NSMutableData dataWithLength:text.length * sizeof(CGGlyph)];
        [text getCharacters:characters.mutableBytes range:NSMakeRange(0, text.length)];
        return CTFontGetGlyphsForCharacters((__bridge CTFontRef)faceFor(face, 42), characters.bytes,
                                            glyphs.mutableBytes, text.length);
    }
}

float quiz_text_height(const uint8_t *bytes, size_t count, uint32_t face, float size, float width) {
    @autoreleasepool {
        // Names, scores and hints recur on every turn. Only measure new layouts on the game thread.
        static NSCache<NSArray *, NSNumber *> *heights;
        if (!heights) {
            heights = [NSCache new];
            heights.countLimit = 512;
        }
        NSString *words = decoded(bytes, count);
        NSArray *key = @[ words, @(face), @(size), @(width) ];
        NSNumber *known = [heights objectForKey:key];
        if (known) return known.floatValue;
        NSAttributedString *text =
            [[NSAttributedString alloc] initWithString:words attributes:@{NSFontAttributeName : faceFor(face, size)}];
        NSRect bounds = [text boundingRectWithSize:NSMakeSize(width, CGFLOAT_MAX)
                                           options:NSStringDrawingUsesLineFragmentOrigin];
        float height = ceil(bounds.size.height);
        [heights setObject:@(height) forKey:key];
        return height;
    }
}
