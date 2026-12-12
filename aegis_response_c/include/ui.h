#ifndef UI_H
#define UI_H

#include "priority_queue.h"
#include "linked_list.h"
#include "resource_manager.h"
#include "ring_buffer.h"

/* ANSI Terminal Color Codes */
#define ANSI_RESET   "\x1b[0m"
#define ANSI_BOLD    "\x1b[1m"
#define ANSI_DIM     "\x1b[2m"
#define ANSI_RED     "\x1b[31m"
#define ANSI_GREEN   "\x1b[32m"
#define ANSI_YELLOW  "\x1b[33m"
#define ANSI_BLUE    "\x1b[34m"
#define ANSI_CYAN    "\x1b[36m"

void ui_init_terminal(void);
void ui_clear_screen(void);
void ui_render_dashboard(
    const PriorityQueue *pq,
    const EmergencyList *active,
    const EmergencyList *completed,
    const ResourceManager *rm,
    const RingBuffer *rb
);
void ui_render_heap_array(const PriorityQueue *pq);
void ui_render_completed_history(const EmergencyList *completed);
void ui_print_menu(void);

#endif /* UI_H */
