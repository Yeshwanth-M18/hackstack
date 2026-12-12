ifeq ($(origin CC),default)
	CC = gcc
endif
CFLAGS = -std=c11 -Wall -Wextra -Wpedantic -O2 -Iinclude
TARGET = aegis_response

ifeq ($(OS),Windows_NT)
	TARGET = aegis_response.exe
endif

SRCS = src/main.c \
       src/priority_queue.c \
       src/linked_list.c \
       src/resource_manager.c \
       src/ring_buffer.c \
       src/ui.c

OBJS = $(SRCS:.c=.o)

.PHONY: all run clean

all: $(TARGET)

$(TARGET): $(OBJS)
	$(CC) $(CFLAGS) -o $@ $^

%.o: %.c
	$(CC) $(CFLAGS) -c -o $@ $<

run: $(TARGET)
	./$(TARGET)

clean:
	rm -f $(OBJS) $(TARGET)
