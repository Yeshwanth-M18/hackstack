#include "ring_buffer.h"
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

void rb_init(RingBuffer *rb) {
    if (!rb) return;
    rb->front = 0;
    rb->rear = 0;
    rb->count = 0;
    memset(rb->logs, 0, sizeof(rb->logs));
}

void rb_push(RingBuffer *rb, const char *fmt, ...) {
    if (!rb || !fmt) return;

    time_t now = time(NULL);
    struct tm *tm_info = localtime(&now);
    char time_buf[16] = "00:00:00";
    if (tm_info) {
        strftime(time_buf, sizeof(time_buf), "%H:%M:%S", tm_info);
    }

    char msg_buf[LOG_MSG_LEN - 12];
    va_list args;
    va_start(args, fmt);
    vsnprintf(msg_buf, sizeof(msg_buf), fmt, args);
    va_end(args);

    snprintf(rb->logs[rb->rear], LOG_MSG_LEN, "[%s] %s", time_buf, msg_buf);
    rb->rear = (rb->rear + 1) % RING_CAPACITY;

    if (rb->count == RING_CAPACITY) {
        rb->front = (rb->front + 1) % RING_CAPACITY;
    } else {
        rb->count++;
    }
}

void rb_print(const RingBuffer *rb) {
    if (!rb) return;
    if (rb->count == 0) {
        printf("  (No telemetry events logged)\n");
        return;
    }

    for (size_t i = 0; i < rb->count; i++) {
        size_t idx = (rb->front + i) % RING_CAPACITY;
        printf("  %s\n", rb->logs[idx]);
    }
}
