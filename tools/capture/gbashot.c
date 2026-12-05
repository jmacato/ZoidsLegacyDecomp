#include <mgba/flags.h>
#include <mgba/core/core.h>
#include <mgba/core/log.h>
#include <mgba-util/png-io.h>
#include <mgba-util/vfs.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define WIDTH 240
#define HEIGHT 160
static color_t video[WIDTH * HEIGHT];
static void quiet(struct mLogger *l, int c, enum mLogLevel v, const char *f, va_list a) { (void)l, (void)c, (void)v, (void)f, (void)a; }
static void shot(const char *out, const char *name) {
    char path[1024];
    snprintf(path, sizeof(path), "%s/%s.png", out, name);
    struct VFile *vf = VFileOpen(path, O_CREAT | O_TRUNC | O_WRONLY);
    if (!vf) exit(1);
    png_structp png = PNGWriteOpen(vf);
    png_infop info = PNGWriteHeader(png, WIDTH, HEIGHT);
    PNGWritePixels(png, WIDTH, HEIGHT, WIDTH, video);
    PNGWriteClose(png, info);
    vf->close(vf);
}
static void run(struct mCore *core, int frames, uint32_t keys) {
    core->setKeys(core, keys);
    for (int i = 0; i < frames; ++i) core->runFrame(core);
    core->setKeys(core, 0);
}
static uint32_t key(char c) {
    switch (c) { case 'A': return 1; case 'B': return 2; case 's': return 4; case 'S': return 8; case 'R': return 16; case 'L': return 32; case 'U': return 64; case 'D': return 128; case 'r': return 256; case 'l': return 512; }
    return 0;
}
int main(int argc, char **argv) {
    if (argc < 4) return 2;
    static struct mLogger logger = {.log = quiet};
    mLogSetDefaultLogger(&logger);
    struct mCore *core = mCoreFind(argv[1]);
    if (!core || !core->init(core)) return 1;
    mCoreInitConfig(core, NULL);
    core->setVideoBuffer(core, video, WIDTH);
    if (!mCoreLoadFile(core, argv[1])) return 1;
    core->reset(core);
    for (int i = 3; i < argc; ++i) {
        char *t = argv[i];
        if (t[0] == 'w') run(core, atoi(t + 1), 0);
        else if (t[0] == 'k') { run(core, 4, key(t[1])); run(core, t[2] ? atoi(t + 2) : 40, 0); }
        else if (t[0] == '!') shot(argv[2], t + 1);
        else if (t[0] == 'm') {
            char k = t[1]; int count = atoi(t + 2); const char *prefix = strchr(t, ':') + 1; int wait = 110;
            for (int n = 0; n < count; ++n) { run(core, 4, key(k)); run(core, wait, 0); char name[64]; snprintf(name, sizeof(name), "%s%03d", prefix, n); shot(argv[2], name); }
        }
    }
    core->deinit(core);
    return 0;
}
