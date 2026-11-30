import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

// Rubik's cube solver: two-phase (Kociemba-style) search core in WebAssembly,
// driven by node-count budgets (deterministic; no clock reads).
// Phase 1: IDA* over phase-1 depth, 6 rotated/inverse views per cube.
// Phase 2: deep DFS to depth 14 (endpoints at all depths) on hard cubes.
// Phase 3: deep DFS to depth 13 with a large budget on the hardest cubes.
// Phase 4: large-budget IDA* on cubes still >= 19 moves.
const WASM_B64 = 'GwV+BdPNPcjtgBRB9ciBMe7G7HaQqG7M4ihKFmc78v/tQBsxFOzky9WKGUMFk8Ie2nPZmFsozlQURkdRCsyDrhxzOuQGA0RnC0xqML+V0aWGSGQTiWz/VRqfPP5pvH+LfbonRfPze/kRmpyidSmnypdoY62sAjkFwhAXdGQnJf48Bo/XfGna21MbSVPscVnv/t8TRq4jFgLuAO6IHMeZb3/efWpiJPveIpi/MDldrrN0tZneCUM8ydZYVMv3GU0me//mLN4hNf//N9Xug2GNI0MdxXKT+16RnV32K9HHL8GUbRdwJuxl7Z4SqMA+u2OWE7dVWGGZcNXWBAq7DP/x+6V/94XfbvJLfCaEjuCWWegJoE7qq+uAUQLLClMNqGrAuRZNm9BAvBK08pY68AnO6jErtDUJN12T7sGuFzAAYQ/Ms6d3aDtE/5+qVvvn/4Gg4ERtDN2WV3QzA9oX5Euhqa8S5wOgNAAoCaDsFchNlFb3VnKWnAKtDaTst0++EFPRLTfk11+IVXXl9Vs2l0J5TXnwj3/j9Z3d1lG+jC2JNKm2iDJsiz4I/nTggSRaAwUQCSgRY8P+HF35qCEFQZPYNAiGtsXFrZdRyE7/QHGeUAVEs2o6uym31HSjMO7mVealA1QpTaPUEcXgB/vNil4Dj7SAPyxZC/zDdaLNTG8W00Lt60uDD7h33LrXBoy4/+8EIl7bxybKv0AI6ZLlRRGq/xhPuhzKf1/3G7siiBWk2jtTmYmfY+4QGqkxy6m/PwvcPk4QAIK5YzDkI4huB3ADEdwAOAhpEsikSaPvEtyUnP4BPTIik9dMg74Y274CEEoZZ9+/PNeIbphg2Qw0TqCT1i3ik5oLdxY4Rp7OEqclBU/xtUCt6ntqbiO4BdzN6u629Ftz1yM1oLl5vrzt7kuy6lI16BGIjb7J5RoYr7dfCtNcfuwSWJrbL4VtnXDPI3eDEzGwkfwKENEeeOTOJ+4FV3/0iZr3osD2yd0W0W1YZpEz+9Cd93w0/g/z195zW/VjUGSaNixvQE64FqyohemcR2579LEaKEtDq/v54vX9Eb7+T8J8WpDXuUCWMQkRCIW1ZN52eBoNwgCgumSoG0b7iM596jOf+5qve8YrGSpTUje4cBwUOqw33y44VKJXRwhG5DMTWX4snBQhnHCNSR7wvD1ZLi0Adw9jEREEqUKRIYtJNXCikGKhbYXR4y+nJ5so7dT7l57hxz/t9+8GKgtDEqfrvhHKlCCBYEFwRvgXJKjgBHFlsLb2tXRyzTpjNWKfcCWslvQTVO1/Pu2HdpyNMuGPBFURl6YtfwkCCMhJFEyb9bhthCnSVqrNNBvp1l8GKhZymT7Xbiuwp6uFDpvptIkuG+m2gR7r6TU89pEgqtn9TbJbP4nCN+J1wLhmHMxQTTuckZpyNGM16XjCmjCViRp3MlM15nRm6jtnM1ffOp+F+sbFLJkbOC0PXFYwog9Sm75YTQxobRtbt7ENbdra+rbtbF279ra2fQdb06GjBR3j/wlBkALjUInLOhG0KM28DLOyTMsxKU9KgXFFRpUYVmZQhX5VjtU4VGdfg11Ntp2x6Zx1F6y6ZIWwRLPAMMcywzHFMyEiFDOmxYg2Q64YcM2JG47ccuCOPffseGDLIxtCf58g1Zpt/Sc4ruEln7sBSvsGPJ70mj1q8qDRvQZ36t0Kc/OtkL0S1VChcr3AoCsD2vq19In1ivTwujldrE5GBy0bmUjtzn8v+eUpNsrLL7t6QYcLO3tOp3M7ekaXM9vbpFvTtjbo0bC1dXrVpVujL7UJ1ZZqqPJpJpOs2twKn1W0tcwXZamW+KqktUW+KWrZC5OC5ifPd1R5TcnJaWyWH7IakpFR3zQ/pYU5Dd6AzwGPVT1Z2aNTe1DevXh3yrq1ohuxLi3vQmnnTulMSU3FNRRVV1hNNIFpIkNmnZZzet4ZRc4sdlYtZ9d2TlfO7dp5VTlV2JVZlZgVGRXo5Wnl8LJYGbQ0cjCv7KYEISsnyapuAn1U6vRW2Yu9WaKlc2VS6YabAkM2iKjSTQxPqGggr+cKBct2GNuZYi2bkm6aIZOsS+YofsoUP+R6JpMsybf4Fl9Lpgi+tLh8iRJ7RY7p5cxo/yEb9I+gXmWO0Wm4Y9i/VaifgGMVLq3BBigL2yRogXHTG0SqgM0UYlQHApmxyabst+bAkH2ym0MCR2+NLdqce+Y1A5tX6YcdBFr65+K+T3XH2S3aBkz/733F7D3V9h79vNT5r/bXPu1kODSwx/QX9ET6T6JXZr37OmMCA5tTXy+5ByeZm8aoph3UN7X7p1L6J9VUe60P94/AYbgz7zUcTD/AwpHS+imysjQVCGzTMdJc+XjugKdJTelssh7RWBTBwEtqYWh0NXlCeOrg+RSeD7FIzotIZW+hVgu2d19DFMMjkvzC0+yac03JWGXRrpxr2NUv3RKrrE7zmN6/jlyPnw5hnvhcPuwNKx7jJSsG571VcWjvNbLeSxXBeokKs5f+znMNVMvvNdB6fveWWhWqDrw+6wUBmDRxneo5FrDbqLtPmZ4Axj3OK0zgyNFjYYVeYoMCaOZLcF7ab6D9dloGxt9SfCZWsP7msZ8Ezm8b+8KCH0odQ6Fi/mBNnn01Ad3voXZgwII7xrv6lRNWa+wjFgVg3OTXK4J2ODQViNhAUIui/7rmtUqrBdKYOXMdbs181bZp27Ud2k7alf8+cP3ZqQQiKSJJqqhyRSkFhnZYh5X1y1TWyqTUhsnDnf6nKTVF7Z6eDohbX4D8LGVB+4cogPEPPlKwSmuT8A9AITl/PxSR9/dBMUX+Xiih2N8DpdTyM1BGbW+3i1MbWtDelJK9hZFjX3VnAtPQKA0cvFUsPOwvpBn19qFpvdRNRHaFCnvarvjHzICeVxzhKRt24cnIFGOH5Eru5XQLqAzhwkciLaKp34iI4eIfrCUwl2Xigt9dFl5bC7S5ISHimZSTUXE14IGmQ6EFBaY8rOecraDSbHQhNXAa+IyIFQog5XuC5JckEhrBDAmJaRDxGhewtnqCKVR+gAfDZpcxAmcrDAtPxk8Py8fPDhcdOD/cixdspZGSsWwhyLNTpAVlVBGGmNhEPiYKKVPzQqlCBRskKRa/Kz7PKquahvHxwmukkOpSvET+32GD64kFZc6kNoq/0NleLqE9UtOCSNH5hm/mlLnXFbQI9G+7DgC6vLrvICaobgyA/lDdOEQE1U0A0NXVTYInMEyFm3Vj+mbF6XOwJqEgF19uSoomF3zizMBKLeMhKR4W0kEwzrIwG5QTM8/jqcRPVRv93LMVgJ5Ax4I/x4UwxA1cCpyfqK4NXAjMBS5O9FIXmA/MBB4O/CnwyERhH3g0cCzw2ESvQTnOaIZsjvCkHB/kkigxR4wU2nGLu81pkb4le7TuNIVD+z/A3LUn/BOvS7s55oGnBetqg+pRvOmecEsjHPJXHpGEZliYbKEFUZHJRbYSyU0ERpFsZJeJY67QAKLwAKqYAUyJBnAFA7QtaWLV9UfkK8MGBuSEVBUPyx00u1/VsP7Xcx2k30HCieefR8SoBrFKYBLWxhr1pEC0NfOjqNZ6slgu5pxz7Dyy7nXTkjXrgeT6VA7c8MyVerpKmokHFAkUao66xZJW4aRrbbDJ/cx+quB53d2Ta5w2v17goZgMUIb0viWsH+vX1ttZ1tFz+Vj0y4Lyq5vDoWqzMtI4ITqMCQHS/TUV/qggo1txWJWUZ/SrXsFG11vDqHZ97fnTn/87dP/e/F/jSq5bvVX+23X4Xi/c6/l7P3d3Z3d3Js7A6Hx3c1Y7sE64PWGfYI5dwUofWzvhjwUktxyX8HvzWe8FaE29mgqrPj7SiYeLYu4NO2CZ2nKcuTmVC55upnfozW3A6dpgd5y7z0m5TBTItMW+RjYZl6v2LYjZH1FgzQTbfoDNoUmGBMZNKaD0FaMnzoippNBRIzIOLGdBm0xhQVxE8tyyUPzYh3vFOEcTxgASAawmwktJlIcKG1jFh8zMhOFU/E5o3WrKijzWkU28ZVTHtTD25+HWLZef3XDGo/qxao9zcQlzsXrkavQF3autDjtoFdt+Cv4bAtCv1E53G6S/SVMZ8+StgnYVnieAptUNuAyaNCPCRQtmGxAoXNwpVLqRO7VI99Lp9A9h1CKX3JaB8pSj4M4KD5pacy9qGXDpOlgDvgVomdvgAn/prUXDzyFHJ58vkBynRNOhtgy1NTl7HlYQR3DSETqZCJNshE0RRIQKEAUURUSpCFFEJYgSKkWUUgwRozJEGZUjymklYiUhAkmqpIadxIM482qMuIRhjlbwens24a7/95c/Ahs9S/q3Y2Mmsrf8dc33w3/TmM2enp5sXzMWXO2Ofm/imOd5vSgIBIEgEASCQBAIAkEgCASBIBAEgkAQCAJB8FeA4xsP/Iu89vds9PRUeEB1Ku84MlQK+QdUJz9vOk+6z3Cf4T7DfYb7DPcZ7jPcZ6iE8/cHicvdta1no2dG/GrgVwwZ1mOBG3VvlDhDeq3RTqyWAl/08ivulBdoVFrf6uSiOuQay+3PYUcAB+gAE2ADIoACQBRQBCgBlAJigDJAOWAlAK0ytcjJerCH2YlGWzVGb4bA0POn3xsNhu+XXtQOXRQAq8mGX22r+o1fKarCSDVYrkarq8maara2WmxErbZAKRtVmy3SZluiLbZU7TamL22ZvrLl+tquVNqithp5JXX6671a0UcF1fnCFtMQyHtP/8WUxIJZBYBiIYMQd9P9z1Kpl9MLu/a/0BoK9YUEv9JQSA6DB+l8hEqlpkHRHr+DtD2nrcZKE2xlW2mSbRUa3XRa8xNVaKLTWiM0F5Ksq7id2B7uYEe4k51BC+vV+pW2NmwhdPgPqGzh7rHR4cyKu5zV2jUBKqzGdrfJ1Op6gOo4WCFozT5A1dtTGtAddDIXNtATdDEfNtIbdLMQNtEX9LAYNtMf9JIPWxgI+jgctjIY9HMkTDEUDHA0bGM4GORYuJkRDX2l3YLH8+gW9trdxcvp2WHy7KPpjsaI4UVqmk3sq/MSbH9edzaAoGiodCznWkRn5zyZWERO74dL6qdqnRpSE5iNdL4lSLcn6c+RH9NtZoZ8/Zn0q0DQoIZN31sJq2EsEZKxtXcGFTB3XUMi8yFqdSKL6UlVMpTdAv22Yf+kYo5FtHoEl3ALS9z2Tq/3Z7zxEuGT0DtxwIrtEyzc5GIhBpyy5hredm+2wMAKbnMZeO8yTaKozNP/FWC7MuFdwm35BZByS5hA5WnOfJEdoVbr1Lq0bq2HenOZ9Dv1RtKwb5wxSgzwkkHqXSzhHPhjnR9jmB3hLu44YQmSRrcDAxPYQ0a2ExkoiBCBCUUWmAovcMnIJqr7zMgDc0Ztopc+N+qBGaMR+JPRnCj8wmgFjhntiV6rkw6jGLJ2vPqJMuT8CxU98GUKRWoR/RO0HlDa+eVfNcDpt2JiGcpV/ypn9OqTJJ9KXlzWN9ou2SaTt+CXOy8mlavKTbrLLMyp1mSSLmmZcc9ZTDoZF4NcsIZ6ENSNRl1YqBOdOjAoi0kLWGkeG81ipzkcNIMLTeNKEzhpHDcaw50m8aCpvpNtFOLWRFolquB/8fbG9IXAAI2CE6SYe7+PxEoTiWhYF9ZxYuEbd0WDd33ioVjgCVjXdOPC22i/c0869g8fe/VgH7NfcYA7KPI54KEjZE5XyeqgQYeRLQMHr82kg19nkZMFDxcbzmoIMYaXgCb6VEywiAY6uqi3ksBIcnCi877PUKB81PSv2B2mlenZEbsqGdo8ZPkAi1zdWq32L95fRE7/yHXP02CTiCrs0pyDEnt1Yvo3l4zU/ne9CwoU2WnfYMoXYJUIRSQIKDYKzlb+WKwOXC/FfiF0PDiDc9QKIpfljtfC11P4+3BcL3hYZN3in3SDCwT6DpcOkoq+oblKeH7YQ+1Gxz5+egIW5UispJn436dr/3jOPEG4VIHwHHNqUaqSS6kScuxmS/UawF05zH1N2rpNy1bDZaI+etiqS30YUUWPOcrOinW2S1dqdyZ9kzmF3Q6sU1b2nDFetsV5IAsJ2mnDhNTTR1RAfz8TGLPMXLF4Kd00NI6j6HpFH2CDR/YcU+ixf48TW+fxlr18ignsLXZ8LVGykExSfJWGoEzqQyJnr31FHXWdRoTi2SBlB78WFHvY8o3Qc6ROS2Pdt5Q6EEgUM4krapyso0E4guoixtatvrPzQBbUfAieIvjy0SmszR0n1yEZkB7wcZLjdK3g3EeYAUOPCy2+tKf469NudFGSXXzgt9bNLtL1WAJVyJNo9cas5ah8zolSpH97tOCLnDAoUPnVnqwi/4qjobunt8CqkU3EYrBlX3LkmGZdVp+ZbGtKF9mYB2GXY1F25E4BvgjLXYb5hnNLpEaOc6ByASZX4HKCJjfQ5X6kIY+aKnk6uMEF9+xBVhcvxeE9cPHuuMoLp7zhJk/claOQIyx8IY3VCwSN2BL/am6Mbf+uuGuzLmjjWhKcb2+NYr3IyO8GC4MuwCDTf9LEXZO3DhMuWwq7W/nUftQKv8BWM7IGov+sR8zA2bv6x82xzk2hUcdTyRAji+1z9qyTvQa0GNSNohH5eU3Q8uCgcqPqZNnQrW4i8auKyBHzgk5FZDVR1PgXw9cZ8LqQ3YB1gEwIh/zTgCJwW0F1DOjahg7JxtikXmrccyLkoheB+N6nOlfm6ztOFZwcXTx3WIEKSMOKb0XIUSqBTGS9XyYOpCPkv0wMaATUl4kdYZzU8aIiInGpKBc3cWD6rZaIn+GTi9MXLov47lkveOLC5QIywWqjIs9HGyQSkvwiSmT2Z9o40Pdyz6Yl+9ZIyHbTZOL2cj8rlyuTXj2xGDVAtkVc2Vl/N7fEI8mqV8CrIDAg1MFuW+Rlgc3bKWOnGj8vdGqt45iHiyOLL7JEL7eRgFnq15hj9hAKULB0TjIpeSxP6S0I4T0SgpQR5awU8FhHAZueGyRY8VmQ1e3JmZNggYhspTY5Q2d/+f5NeQcBge1HNC+FS+nsza369PlP8XbfOklQPefMNLHAlFhUIT57F0HOAoaoZLBuvsu+EP2hmZfz024ifPOmILgSviRjOD0Qg72ed4rABRW8U79rr5BhAt8ZWQGMnASnVkQgwaNkpBDfT8ZDsk5Hus5Gts5Hvi5GsS5Hua5Gta5H/bVmrrmZ67V2rokdvIn7jdwGP/kNYQob4hQ3pCltyFPeUKayoU51Q5vahj71DWMaG+Y0N6xpbdjT3nCms+FOd8NbvBnn2Hb+s1Nb4R/lvOxvKf5ovF0WpMsmZ+/obNg39uESotMmc1yaG8Y0NvSpb2hT21CnuqFMZUOe8oY0pQ1xihvCFDb4yW9wk9tgJ7vBTOZ+/ZLqS5wQjfrlnyjXxSjW+cjX2cjW6UjXyUjW8YjXAQR05Awy6zloc/rj6xBm/jTPMPJ9Ri1pzyGDTwIGX98vxaYUhsR8vgD7Riz+yXIz5PgFqmAb7tlD+RQs2V0NNHzacCJmyfdEtCHawPJU5MSPJGQiYc3s1MOQlh6qkzEeCr9oi3VqckeezgGSWI9FTrBhq3CGLb5LOxxWwtrgz2JuiWC3XjbYFdDRV5m1NYrccgUys+jsOvSnLg0Luy4LIu/BoETcCJvs16QC5NCfLWilgQtwrc3X+mXZn0YwVB0GHjF0etTQ5TFDt8cNPZ5m6PV0Q59nGPo90zDgWYZBzzYMtR1EfpmWATKHqaMmlaDUEYdyD++wM2MQu78JZKjYbOqQKMQdyfY1wu/czfx5ifW2vPGqGnqsVWRIJqNpe7k7aBtzk40hivtWD97goiGPviMIU8skkZCkh4fkfpmo0KDFLxMNDOTlpuS87f1xG5RCjPb3vUnHMYh5fGizou1D1/UBohm4FasPncF7GIKHydbBWLSLeDgcoxt6TOSiftgib4HDOaitck0uXgj2QHIjNedHFMPkWEoKy2mlc2GPp7WKDFIpC4sPzmOpKcLNUJumd9GbqDsSJGu0Zsszx1dWcxaRHbu56C4R6TlR2GOrq5LExXHjsGwIv8LFi4PW2RH6W7LLueEX3dL1fEiRWxCcm9uK3DsD+zna24I9XpHBlQbuV3CZ4Bi7VvFsfWxOzmDuHKfdOcsNjgaDOyfsVlOwB5nwuymMoiVBSL96sCckVOKwQCAG1Vh6fvui9G7kaFcfD/YP8nkLiov1nX++pV+4JWNjJtxCkpeliVPgcDIO5JKJ+bpBQPHIj0ePcyYpuVriy18Pl0j+VxO6fgkvOnj945Mg61WWjyL9muqqZG54C3yXGGIaZTS6pBfOfDhrS/wrIIPLql8Z/cXFZRcde+bSQ0vRoMOABdZqJsKbeGmrusiBITum0uZEYMWvFhfuDkss89UeltzO4dajuz11hgK8EDxZCsT70WWSHreOHSiATuWGpsCLRZT0v2I+Y0irsoAHmV6XwJjDtE9czOM2VvQHJF8Glzgix1LAyVL7EK4QBcDHLohLkcl8+UgpK/jNbJpvm4cke7/M/VpZd0Mr0fgvg9RF2lVQ9VDciO9f+kkmkkwQmmCsumHKiuSxmSoJkQkmE5VMFDLRyEQnEwNNLLDChA12PAyG7B1YvR2L3LDJiV2uONTF57iEUk5p2B3qPoQKQ+9mAEwVQ6NINeZ7/JjLy3549lDDMoC70S8uvVF5+tgRJu7uTbYeuF7kFcQ1ZB4itNHck83ajYXZXwuTKq7GhlZVp4HFkLLuCuXs04usRplS8srSzoD4tfZE7jx8UIGYwu6hsmfOz1xI8XZ/EX3zJK5k5od2ZxFtIyi9QqkRsuhk0Wam6ctCQHZE8sBQkns4PcTv8DqSZbZdCIBigSKoLXIbC6mksQRJbz6HUJkrmfX3fbfEv1ocOBlbDDdDOjMl1lhF/VNLr/ZglrjGFJKIlLNvyrvTJJwboWmIPEKRyNwy81e6iru9+ES4UFsiUzKfY8pD0tzclHrLgRFFXCMfXXtYtMzEyc9HEMF3U3J4XHxcLwTGvUkgMu4OEkHBqCQBgoLRhYcIZJ2OdJ2NbJ2PfF2MYl2Ocl2NalVvlYz6GyuMrg+rZNTfWIU4VphYdmpv4I9iKvNbij8abpcF6bmJ2Tsy9+uXVB8ikRr1y/FQrotRrPORr7ORrdORrpORrOMRrwMI6MgUicCixVzlNjacSWWybpZSKB0FQuKxMeWLmRQcPwOz+9ULlMjaF0lcL9HksmSViWwPCuiKblo/h0Skn2kSO5PuywzLGA95WINDZKmKDDAchZhrnMK4QWeejgWOgXYihLlyXzODShfTejqWeBpGPY4Rj6HpUeQeSTHMilkgbWE4L0NJytGvJRJjxcm77HuCxKPSK2FSIcuwYnCifI0qCFSbZvF7rHuLkO5IkDbQBKTvm6f/2diwpIpcFETuy6E0l4V+eb1JTumG/xdhtWgot1tFgeJKKKlUpSldGcqirMpUNmVXDuVUbsql3/VHFLy0Wff+HbngUtDLOLfEneG4z8GGp7tVBR4JXnTnNbjK+fGKIZaoL/qqT33T9ssK0lz1E/1LPAnTDBALXcyx+ZQqJQW5w500yjhQoFBpiZZ7u0sFGu0NtYl3AdnjHDlV+KZMMHhggRDPlHKdw6qPEzEOLHcXFBln5B6B87DVF/f6DWkDxJddYqxYi6PjW/iX6v8U54ekVU/xnpacmLOC//wafQzJHKTb0+uXftcf+pP+rL2IV3iDd/iAz2q+4OV9wbv3iQ/5gU/yHZ/lG74or1vkdYts/47uU/3M8gMN1EBUoaT3cIB6s6nlvxUYgp8sO7mVtq6ps5+uDTkGB/s0I8Il/XGiEAZWqQAZc6lP/EDh1q9ACJXOmxf84E+UqlDKuMKXPMhL2cKIcTVutjd6SzhIgSr9xSUqvDPWGBIzta0GbupupI0lUbljO6xjyjua43xLXOkIi4VH7MtWQJ8UmXOAIr8/OE4npaAC02miDAjlmm5wQsHQdEY0yoDrBhDKNrw+UJ1xohlAmME1qkP/GAUgZCYnNI3XC0Ban42PcLpp2Y5JKHOWgO8CsIa5uUw02zlablo0a7MZYOVU3zLt7A32F8QM6FNSCPLEzX04hFq2w10jmhESVOgiJp4ezlLDYfFw8PaPB9VkO9HvMVtT/siqY/xMsK35209YbuujMbzz5zz0dXce7hPOLdrXH6a2u8AlVed/wO6yte/m0w4ILd6bkNiEQj+NfgYzLGY49PDoF5CKyCT0yuhRUKicgv6TppfL3dGUeOcx3hXRP7pRxBlN9Kvd7SrBO8t+/8LF2TUpbEh7muSLFLl3mq5lty+jArw3i54cnp/WCKt+2+Np2gf9S0YcwaoMb/GtbvYSkq2ZB8Bu6sr/yP0Bhe+v+wpO0/pBYX/n6/x8lW119s+mdietbqtfrnRf6w90q6Cxqn1v6LreV7H62j2hAz5t6oAvH3VGm3yn6X6f';const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];
function composeMove(a, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const f = b.cp[i]; cp[i] = a.cp[f]; co[i] = (a.co[f] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = b.ep[i]; ep[i] = a.ep[f]; eo[i] = (a.eo[f] + b.eo[i]) & 1; }
  return { cp, co, ep, eo };
}
const ID = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
const MOVES = [];
for (let f = 0; f < 6; f++) { let m = ID; for (let p = 0; p < 3; p++) { m = composeMove(m, BASIC[f]); MOVES.push(m); } }
function applyMove(cube, mv) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const f = mv.cp[i]; cp[i] = cube.cp[f]; co[i] = (cube.co[f] + mv.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = mv.ep[i]; ep[i] = cube.ep[f]; eo[i] = (cube.eo[f] + mv.eo[i]) & 1; }
  return { cp, co, ep, eo };
}
const CF = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
const EF = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
const CCOL = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const ECOL = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
function fromFacelets(s) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CF[i][ori]] !== 'U' && s[CF[i][ori]] !== 'D') ori++;
    const c1 = s[CF[i][(ori + 1) % 3]], c2 = s[CF[i][(ori + 2) % 3]], c0 = s[CF[i][ori]];
    let j = -1;
    for (let k = 0; k < 8; k++) if (CCOL[k][0] === c0 && CCOL[k][1] === c1 && CCOL[k][2] === c2) { j = k; break; }
    cp[i] = j; co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EF[i][0]], b = s[EF[i][1]];
    let j = -1, o = 0;
    for (let k = 0; k < 12; k++) if (ECOL[k][0] === a && ECOL[k][1] === b) { j = k; break; }
    if (j < 0) { o = 1; for (let k = 0; k < 12; k++) if (ECOL[k][0] === b && ECOL[k][1] === a) { j = k; break; } }
    ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}
function inverseCube(c) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[c.cp[i]] = i; co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[c.ep[i]] = i; eo[c.ep[i]] = c.eo[i]; }
  return { cp, co, ep, eo };
}
function rotationCubies() {
  const pos = [], nrm = [];
  const add = (p, n) => { pos.push(p); nrm.push(n); };
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([c - 1, 1, r - 1], [0, 1, 0]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([1, 1 - r, 1 - c], [1, 0, 0]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([c - 1, 1 - r, 1], [0, 0, 1]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([c - 1, -1, 1 - r], [0, -1, 0]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([-1, 1 - r, c - 1], [-1, 0, 0]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([1 - c, 1 - r, -1], [0, 0, -1]);
  const key = (p, n) => p.join(',') + '|' + n.join(',');
  const lookup = new Map();
  for (let i = 0; i < 54; i++) lookup.set(key(pos[i], nrm[i]), i);
  const toCubie = (M) => {
    const pi = new Array(54);
    for (let i = 0; i < 54; i++) pi[i] = lookup.get(key(M(pos[i]), M(nrm[i])));
    const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    for (let c = 0; c < 8; c++) {
      const moved = CF[c].map((f) => pi[f]);
      for (let j = 0; j < 8; j++) if (CF[j].every((f) => moved.includes(f))) { cp[j] = c; co[j] = CF[j].indexOf(moved[0]); break; }
    }
    for (let c = 0; c < 12; c++) {
      const moved = EF[c].map((f) => pi[f]);
      for (let j = 0; j < 12; j++) if (EF[j].every((f) => moved.includes(f))) { ep[j] = c; eo[j] = EF[j].indexOf(moved[0]); break; }
    }
    return { cp, co, ep, eo };
  };
  const rotX = ([x, y, z]) => [x, -z, y];
  const rotZ = ([x, y, z]) => [-y, x, z];
  return [ID, toCubie(rotX), toCubie(rotZ)];
}
let ROTATIONS = null;
function moveIndexOf(m) {
  for (let i = 0; i < 18; i++) {
    const t = MOVES[i];
    let ok = true;
    for (let k = 0; k < 8 && ok; k++) if (t.cp[k] !== m.cp[k] || t.co[k] !== m.co[k]) ok = false;
    for (let k = 0; k < 12 && ok; k++) if (t.ep[k] !== m.ep[k] || t.eo[k] !== m.eo[k]) ok = false;
    if (ok) return i;
  }
  return -1;
}
const FACES = 'URFDLB';
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
const invMove = (m) => ((m / 3) | 0) * 3 + (2 - (m % 3));
function viewsOf(cube) {
  if (!ROTATIONS) ROTATIONS = rotationCubies();
  const out = [];
  for (const R of ROTATIONS) {
    const Rinv = inverseCube(R);
    const rotated = composeMove(composeMove(Rinv, cube), R);
    out.push({ cube: rotated, map: (sol) => sol.map((mp) => moveIndexOf(composeMove(composeMove(R, MOVES[mp]), Rinv))) });
    const invRotated = inverseCube(rotated);
    out.push({ cube: invRotated, map: (sol) => sol.slice().reverse().map(invMove).map((mp) => moveIndexOf(composeMove(composeMove(R, MOVES[mp]), Rinv))) });
  }
  return out;
}
const FACE_OF = (m) => (m / 3) | 0;
function simplify(moves) {
  let m = moves.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < m.length && !changed; i++) {
      const f1 = FACE_OF(m[i]);
      for (let j = i + 1; j < m.length; j++) {
        const fj = FACE_OF(m[j]);
        if (fj === f1) {
          const p = ((m[i] % 3) + 1 + (m[j] % 3) + 1) % 4;
          m.splice(j, 1);
          if (p === 0) m.splice(i, 1); else m[i] = f1 * 3 + p - 1;
          changed = true;
          break;
        }
        if ((fj % 3) !== (f1 % 3)) break;
      }
    }
  }
  return m;
}


const ex = new WebAssembly.Instance(new WebAssembly.Module(brotliDecompressSync(Buffer.from(WASM_B64, 'base64'))), {}).exports;
ex.init();
const mem = new Uint8Array(ex.memory.buffer);
const inPtr = ex.inbuf(), outPtr = ex.outbuf();

const B1 = 2000000, B2 = 4200000, B3 = 11000000, B4 = 10000000;
const CAP2 = 200000000, CAPT = 270000000, CAP4 = 340000000, CAP5 = 260000000;
const STOP1 = 17, TOPK = 3, TARGET = 15;
let totalNodes = 0;

function fill(cube) {
  for (let i = 0; i < 8; i++) { mem[inPtr + i] = cube.cp[i]; mem[inPtr + 8 + i] = cube.co[i]; }
  for (let i = 0; i < 12; i++) { mem[inPtr + 16 + i] = cube.ep[i]; mem[inPtr + 28 + i] = cube.eo[i]; }
}
function readSol(len, v) {
  const moves = [];
  for (let i = 0; i < len; i++) moves.push(mem[outPtr + i]);
  return simplify(v.map(moves));
}
function isSolvedCube(c) {
  return c.cp.every((x, i) => x === i) && c.co.every(x => x === 0) &&
    c.ep.every((x, i) => x === i) && c.eo.every(x => x === 0);
}
function verifies(cube, sol) {
  return isSolvedCube(sol.reduce((c, m) => applyMove(c, MOVES[m]), cube));
}
function consider(e, len, v) {
  if (len < 0) return 99;
  const sol = readSol(len, v);
  if (!verifies(e.cube, sol)) return 99;
  if (!e.best || sol.length < e.best.len) e.best = { len: sol.length, sol };
  return sol.length;
}

function solveAll(entries) {
  // Phase 1: IDA* per view.
  for (const e of entries) {
    if (isSolvedCube(e.cube)) { e.best = { len: 0, sol: [] }; e.viewLens = e.views.map(() => 0); continue; }
    e.viewLens = [];
    for (const v of e.views) {
      if (e.best && e.best.len <= STOP1) { e.viewLens.push(99); continue; }
      fill(v.cube);
      const len = ex.solve(B1, e.best ? e.best.len - 1 : 21, TARGET);
      totalNodes += ex.nodes_used();
      e.viewLens.push(consider(e, len, v));
    }
  }
  // Fallback: any cube still unsolved gets escalated budgets (globally bounded).
  for (const e of entries) {
    if (e.best) continue;
    for (const v of e.views) {
      if (totalNodes >= 320000000) break;
      fill(v.cube);
      const len = ex.solve(Math.min(30000000, 320000000 - totalNodes), 24, 0);
      totalNodes += ex.nodes_used();
      consider(e, len, v);
      if (e.best) break;
    }
    if (!e.best && totalNodes < 320000000) {
      fill(e.views[0].cube);
      const len = ex.solve(Math.min(60000000, 320000000 - totalNodes), 30, 0);
      totalNodes += ex.nodes_used();
      consider(e, len, e.views[0]);
    }
  }
  const worstFirst = (a, b) => (b.best ? b.best.len : 99) - (a.best ? a.best.len : 99);
  // Phase 2: deep DFS D=14 on hard cubes (stop after first improvement).
  for (const e of [...entries].sort(worstFirst)) {
    if (!e.best || e.best.len < 18) continue;
    const before = e.best.len;
    for (const v of e.views) {
      if (e.best.len <= TARGET || totalNodes >= CAP2 || e.best.len < before) break;
      fill(v.cube);
      const len = ex.solve_sp(B2, e.best.len - 1, TARGET, 14);
      totalNodes += ex.nodes_used();
      consider(e, len, v);
    }
  }
  // Phase 3: deep DFS D=13, large budget, top views of hardest cubes.
  for (const e of [...entries].sort(worstFirst)) {
    if (!e.best || e.best.len < 19) continue;
    const before = e.best.len;
    const order = e.views.map((v, i) => i).sort((a, b) => e.viewLens[a] - e.viewLens[b]).slice(0, TOPK);
    for (const vi of order) {
      if (e.best.len <= TARGET || totalNodes >= CAPT || e.best.len < before) break;
      const v = e.views[vi];
      fill(v.cube);
      const len = ex.solve_sp(B3, e.best.len - 1, TARGET, 13);
      totalNodes += ex.nodes_used();
      consider(e, len, v);
    }
  }
  // Phase 4: large-budget IDA* on cubes still >= 19 moves.
  for (const e of [...entries].sort(worstFirst)) {
    if (!e.best || e.best.len < 19) continue;
    const before = e.best.len;
    for (const v of e.views) {
      if (e.best.len <= TARGET || totalNodes >= CAP4 || e.best.len < before) break;
      fill(v.cube);
      const len = ex.solve(B4, e.best.len - 1, TARGET);
      totalNodes += ex.nodes_used();
      consider(e, len, v);
    }
  }
  // Phase 5 (hunt): spend any remaining node budget on the worst cubes,
  // searching phase-1 depths 14..16 for a one-move improvement.
  for (const e of [...entries].sort(worstFirst)) {
    if (!e.best || e.best.len < 18) continue;
    const before = e.best.len;
    const order = e.views.map((v, i) => i).sort((a, b) => e.viewLens[a] - e.viewLens[b]);
    for (const vi of order) {
      if (e.best.len <= TARGET || totalNodes >= CAP5 || e.best.len < before) break;
      const v = e.views[vi];
      fill(v.cube);
      const len = ex.solve_range(Math.min(CAP5 - totalNodes, 25000000), e.best.len - 1, e.best.len - 1, 14, 16);
      totalNodes += ex.nodes_used();
      consider(e, len, v);
    }
  }
}

function main() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const entries = [];
  for (const id of readdirSync(I).sort()) {
    let cube;
    try {
      cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
    } catch {
      continue;
    }
    entries.push({ id, cube, views: viewsOf(cube), best: null, viewLens: [] });
  }
  solveAll(entries);
  for (const e of entries) {
    mkdirSync(join(O, e.id), { recursive: true });
    const moves = e.best ? e.best.sol : [];
    writeFileSync(join(O, e.id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  }
}

main();
