| file                           | next R | RC adj. R     | plain R | f0.8 R        | next P | plain P | f0.8 P        | gzip next | gzip RC | ratio | compiled next | compiled RC | work rules   |
| ------------------------------ | ------ | ------------- | ------- | ------------- | ------ | ------- | ------------- | --------- | ------- | ----- | ------------- | ----------- | ------------ |
| base/bailout                   | 2      | 2 (raw 2)     | 2       | 1 (1 wrong)   | 2      | 2       | 1 (1 wrong)   | 197       | 197     | 1.000 | 0/1           | 0/1         | pass         |
| base/callback                  | 1      | 1 (raw 1)     | 3       | 1             | 1      | 3       | 1             | 337       | 496     | 0.679 | 1/1           | 1/1         | pass         |
| base/deepprop                  | 1      | 1 (raw 1)     | 4       | 2             | 1      | 4       | 2             | 269       | 412     | 0.653 | 1/1           | 1/1         | pass         |
| base/derived                   | 2      | 4 (raw 4)     | 6       | 2             | 2      | 6       | 2             | 324       | 450     | 0.720 | 1/1           | 1/1         | pass         |
| base/earlyreturn               | 1      | 1 (raw 1)     | 7       | 2             | 1      | 7       | 2             | 414       | 579     | 0.715 | 1/1           | 1/1         | pass         |
| base/forloop                   | 11     | 11 (raw 11)   | 17      | 0 (3 wrong)   | 11     | 17      | 0 (3 wrong)   | 338       | 453     | 0.746 | 1/1           | 1/1         | pass         |
| base/hook                      | 6      | 6 (raw 6)     | 6       | 2             | 6      | 6       | 2             | 295       | 434     | 0.680 | 2/2           | 1/1         | pass         |
| base/jsxprops                  | 1      | 1 (raw 1)     | 6       | 4             | 1      | 6       | 4             | 315       | 457     | 0.689 | 1/1           | 1/1         | pass         |
| base/map                       | 2      | 7 (raw 7)     | 13      | 2             | 2      | 13      | 2             | 347       | 442     | 0.785 | 1/1           | 1/1         | pass         |
| base/mutate                    | 2      | 2 (raw 2)     | 6       | 1             | 2      | 6       | 1             | 314       | 496     | 0.633 | 1/1           | 1/1         | pass         |
| base/statememo                 | 1      | 1 (raw 1)     | 1       | 1             | 1      | 1       | 1             | 359       | 581     | 0.618 | 1/1           | 1/1         | pass         |
| base/switch                    | 2      | 2 (raw 2)     | 4       | 2             | 2      | 4       | 2             | 397       | 504     | 0.788 | 1/1           | 1/1         | pass         |
| base/ternary                   | 1      | 2 (raw 2)     | 3       | 1             | 1      | 3       | 1             | 282       | 393     | 0.718 | 1/1           | 1/1         | pass         |
| base/trycatch                  | 2      | 2 (raw 2)     | 4       | 2             | 2      | 4       | 2             | 330       | 482     | 0.685 | 1/1           | 1/1         | pass         |
| base/usectx                    | 0      | 0 (raw 0)     | 0       | 0 (1 wrong)   | 0      | 0       | 0 (1 wrong)   | 293       | 428     | 0.685 | 1/1           | 1/1         | pass         |
| tuning/alias_branch            | 4      | 4 (raw 4)     | 4       | 0 (2 wrong)   | 4      | 4       | 0 (2 wrong)   | 271       | 442     | 0.613 | 1/1           | 1/1         | pass         |
| tuning/alias_child             | 3      | 3 (raw 3)     | 8       | 4             | 3      | 8       | 4             | 323       | 489     | 0.661 | 1/1           | 1/1         | pass         |
| tuning/alias_closure           | 4      | 4 (raw 4)     | 4       | 0 (1 wrong)   | 4      | 4       | 0 (1 wrong)   | 193       | 471     | 0.410 | 1/1           | 1/1         | pass         |
| tuning/alias_field             | 4      | 4 (raw 4)     | 4       | 0 (1 wrong)   | 4      | 4       | 0 (1 wrong)   | 287       | 491     | 0.585 | 1/1           | 1/1         | pass         |
| tuning/alias_push              | 4      | 4 (raw 4)     | 4       | 0 (1 wrong)   | 4      | 4       | 0 (1 wrong)   | 274       | 444     | 0.617 | 1/1           | 1/1         | pass         |
| tuning/alias_spread            | 3      | 3 (raw 3)     | 3       | 0 (1 wrong)   | 3      | 3       | 0 (1 wrong)   | 274       | 457     | 0.600 | 1/1           | 1/1         | pass         |
| tuning/alias_unknown           | 4      | 4 (raw 4)     | 4       | 0 (2 wrong)   | 4      | 4       | 0 (2 wrong)   | 276       | 467     | 0.591 | 1/1           | 1/1         | pass         |
| tuning/callback_globals        | 8      | 3 (raw 1)     | 8       | 1 (9 wrong)   | 8      | 8       | 1 (9 wrong)   | 577       | 858     | 0.672 | 6/6           | 6/6         | **above RC** |
| tuning/control_assign          | 4      | 4 (raw 4)     | 4       | 4             | 4      | 4       | 4             | 411       | 611     | 0.673 | 4/4           | 4/4         | pass         |
| tuning/discard_strict          | 3      | 3 (raw 3)     | 10      | 3             | -      | -       | -             | 432       | 702     | 0.615 | 2/2           | 2/2         | pass         |
| tuning/discard_suspense_mount  | 6      | 6 (raw 6)     | 7       | 6             | 4      | 5       | 4             | 421       | 583     | 0.722 | 2/2           | 2/2         | pass         |
| tuning/discard_suspense_update | 4      | 9 (raw 9)     | 13      | 4 (5 wrong)   | -      | -       | -             | 423       | 584     | 0.724 | 2/2           | 2/2         | pass         |
| tuning/discard_transition      | 4      | 4 (raw 4)     | 21      | 10            | 4      | 15      | 8             | 403       | 693     | 0.582 | 1/1           | 1/1         | pass         |
| tuning/escaping_closure        | 11     | 11 (raw 11)   | 21      | 13            | 11     | 21      | 13            | 1054      | 1470    | 0.717 | 3/3           | 3/3         | pass         |
| tuning/hook_effect_event       | 2      | 2 (raw 2)     | 2       | 2             | -      | -       | -             | 305       | 541     | 0.564 | 1/1           | 1/1         | pass         |
| tuning/hook_nested             | 11     | 11 (raw 11)   | 15      | 4             | 11     | 15      | 4             | 404       | 613     | 0.659 | 3/3           | 2/2         | pass         |
| tuning/hook_object             | 5      | 5 (raw 5)     | 5       | 0             | 5      | 5       | 0             | 393       | 692     | 0.568 | 2/2           | 2/2         | pass         |
| tuning/hook_use_cond           | 1      | 6 (raw 6)     | 6       | 1 (1 wrong)   | 1      | 6       | 1 (1 wrong)   | 333       | 460     | 0.724 | 1/1           | 1/1         | pass         |
| tuning/loop_shapes             | 23     | 52 (raw 52)   | 75      | 11 (12 wrong) | 24     | 75      | 12 (12 wrong) | 941       | 1031    | 0.913 | 10/10         | 8/10        | pass         |
| tuning/stable_children         | 16     | 23 (raw 23)   | 35      | 10            | 16     | 35      | 10            | 1036      | 1296    | 0.799 | 5/5           | 5/5         | pass         |
| tuning/throw_boundary_swap     | 3      | 3 (raw 3)     | 4       | 2 (2 wrong)   | 3      | 4       | 1 (3 wrong)   | 601       | 844     | 0.712 | 2/2           | 2/2         | pass         |
| tuning/throw_call              | 3      | 3 (raw 3)     | 6       | 2 (3 wrong)   | 2      | 5       | 1 (5 wrong)   | 522       | 692     | 0.754 | 2/2           | 2/2         | pass         |
| tuning/throw_group             | 6      | 13 (raw 13)   | 13      | 5 (2 wrong)   | 4      | 11      | 3 (5 wrong)   | 618       | 729     | 0.848 | 2/2           | 2/2         | pass         |
| tuning/throw_row               | 16     | 28 (raw 28)   | 40      | 22 (2 wrong)  | 10     | 34      | 16 (4 wrong)  | 583       | 746     | 0.782 | 2/2           | 2/2         | pass         |
| heldout/cart_summary           | 19     | 24 (raw 24)   | 65      | 22            | 19     | 65      | 22            | 1913      | 2377    | 0.805 | 5/5           | 5/5         | pass         |
| heldout/dashboard_card         | 12     | 12 (raw 12)   | 54      | 23 (2 wrong)  | 12     | 54      | 23 (2 wrong)  | 1900      | 2771    | 0.686 | 4/4           | 3/4         | pass         |
| heldout/form_validation        | 25     | 25 (raw 25)   | 72      | 29            | 25     | 72      | 29            | 2500      | 2995    | 0.835 | 2/2           | 2/2         | pass         |
| heldout/hex_input              | 0      | 0 (raw 0)     | 0       | 0             | 0      | 0       | 0             | 1356      | 1865    | 0.727 | 3/3           | 2/3         | pass         |
| heldout/hue_slider             | 0      | 0 (raw 0)     | 0       | 0             | 0      | 0       | 0             | 2390      | 2752    | 0.868 | 4/4           | 2/4         | pass         |
| heldout/list_filters           | 13     | 13 (raw 13)   | 13      | 8             | 13     | 13      | 8             | 2370      | 3035    | 0.781 | 3/3           | 3/3         | pass         |
| heldout/modal_effects          | 10     | 10 (raw 10)   | 34      | 20            | 10     | 34      | 20            | 1896      | 2602    | 0.729 | 4/4           | 3/4         | pass         |
| heldout/otp_input              | 0      | 0 (raw 0)     | 0       | 0 (33 wrong)  | 0      | 0       | 0 (33 wrong)  | 2513      | 2804    | 0.896 | 1/2           | 1/2         | pass         |
| heldout/table_sort             | 68     | 158 (raw 158) | 212     | 44            | 68     | 212     | 44            | 2217      | 2625    | 0.845 | 2/2           | 2/2         | pass         |
| heldout/tree_view              | 40     | 40 (raw 40)   | 58      | 25            | 40     | 55      | 25            | 1806      | 1634    | 1.105 | 2/2           | 1/2         | pass         |
| heldout2/accordion             | 4      | 4 (raw 4)     | 4       | 4             | 4      | 4       | 4             | 2663      | 3472    | 0.767 | 9/10          | 10/10       | pass         |
| heldout2/discussions_table     | 8      | 22 (raw 22)   | 64      | 1             | 8      | 64      | 1             | 3225      | 3695    | 0.873 | 18/18         | 18/18       | pass         |
| heldout2/form_check            | 14     | 38 (raw 38)   | 41      | 5             | 14     | 41      | 5             | 2804      | 3724    | 0.753 | 6/6           | 6/6         | pass         |
| heldout2/list_group            | 5      | 5 (raw 5)     | 5       | 2             | 5      | 5       | 2             | 2638      | 3695    | 0.714 | 8/9           | 9/9         | pass         |
| heldout2/pagination            | 13     | 13 (raw 13)   | 13      | 7             | 13     | 13      | 7             | 2596      | 4004    | 0.648 | 8/8           | 8/8         | pass         |
| heldout2/pricing_plans         | 31     | 38 (raw 38)   | 48      | 16            | 28     | 39      | 16            | 3084      | 3499    | 0.881 | 3/3           | 3/3         | pass         |
| heldout2/toast_stack           | 8      | 21 (raw 21)   | 27      | 7             | 8      | 27      | 7             | 2425      | 3559    | 0.681 | 9/10          | 9/10        | pass         |
| heldout2/toaster_store         | 49     | 45 (raw 45)   | 74      | 19            | 49     | 74      | 19            | 3064      | 3654    | 0.839 | 6/6           | 4/6         | **above RC** |
| heldout3/clock                 | 117    | 91 (raw 91)   | 117     | 16            | 117    | 117     | 16            | 2711      | 4745    | 0.571 | 5/5           | 5/5         | **above RC** |
| heldout3/product_page          | 17     | 12 (raw 12)   | 29      | 7             | 17     | 29      | 7             | 6057      | 7038    | 0.861 | 16/16         | 14/16       | **above RC** |
| heldout3/progress              | 24     | 24 (raw 24)   | 24      | 3 (14 wrong)  | 24     | 24      | 3 (14 wrong)  | 4389      | 4638    | 0.946 | 5/6           | 5/6         | pass         |
| heldout3/rate                  | 88     | 73 (raw 73)   | 88      | 13 (8 wrong)  | 88     | 88      | 13 (8 wrong)  | 3685      | 4828    | 0.763 | 3/5           | 4/5         | **above RC** |
| heldout3/search_filter         | 42     | 42 (raw 42)   | 61      | 14            | 42     | 61      | 14            | 3181      | 4362    | 0.729 | 10/11         | 11/11       | pass         |
| heldout3/steps                 | 89     | 89 (raw 89)   | 113     | 5 (1 wrong)   | 89     | 113     | 5 (1 wrong)   | 4229      | 5326    | 0.794 | 4/5           | 4/5         | pass         |
| heldout3/switch                | 14     | 14 (raw 14)   | 32      | 6             | 14     | 32      | 6             | 2218      | 2334    | 0.950 | 4/4           | 3/4         | pass         |
| heldout3/year_view             | 186    | 174 (raw 174) | 186     | 5 (26 wrong)  | 186    | 186     | 5 (26 wrong)  | 4646      | 5890    | 0.789 | 7/7           | 7/7         | **above RC** |
