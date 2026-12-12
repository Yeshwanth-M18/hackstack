#ifndef RING_BUFFER_H
#define RING_BUFFER_H

#include <stddef.h>

#define RING_CAPACITY 20
#define LOG_MSG_LEN 128

typedef struct {
    char logs[RING_CAPACITY][LOG_MSG_LEN];
    size_t front;
    size_t rear;
    size_t count;
} RingBuffer;

void rb_init(RingBuffer *rb);
void rb_push(RingBuffer *rb, const char *fmt, ...);
void rb_print(const RingBuffer *rb);

#endif /* RING_BUFFER_H */
