import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

// Rubik's cube solver: two-phase (Kociemba-style) search core in WebAssembly,
// driven by node-count budgets (deterministic; no clock reads).
// Phase 1: IDA* over phase-1 depth, 6 rotated/inverse views per cube.
// Phase 2: deep DFS to depth 14 (endpoints at all depths) on hard cubes.
// Phase 3: deep DFS to depth 13 with a large budget on the hardest cubes.
// Phase 4: large-budget IDA* on cubes still >= 19 moves.

const WASM_B64 = 'G8tuRUdz2DhAjD16XsLGVfBuh5Se95oM+f+UQMcYntpFoVLY6w6o1WIvHDuMKKRzvrvb8kJ7AgSJyaHGEuF8lUdwvvecaFW/2F0Wp3r0TCB4yldjAWHFa0ZIMut//820+6BB/dQzskxtKNd5LwuTsEneZd1l+jVwmzUKYCusZdXWODhbJRPLPMsyUaLdmgCwlhOG5//9e/soX+Ki2edXYYsZ7yFj3kADqATLrH6krgCtnG0vRX/CJcaiUv6+QiOZnSvvTm2UZXAC6937r7OjlWbVb3vPNvvHiBmlIerg0ATwikg4zmCeTcCBv8kVUmNzzJJ2rIDs3IzYTftCmhEbQ0+sCIUGJIiY2+TKLGCcb1QNbhO4WCnEh/a80NLFwO+o3hR/FPOt6adWa911XUl5gfFHLICrrn2A/AkBDaBMAmTwHPnIhrahdT206i9b+qWvX3fvE5gkHUOQXTzdM8YjTOKLtN07s1ZPj6SbXcn2jnFllIySTLDGWdmfITygIDWQylc5URRckP8guyiiEJBocuIHpk/fFlAWSGOxuh0L7cqDFkNpZnm6YLJk7emhp7/X19R9lHQOcfoJN6Ob1kE6WCZAtXFi1Cyg+EE/wfI0ghBD64J2Ux3wi+ooJsfX9qAUUMAYlG7a3n0bPyFRDkgm/bScbkP2zCJuREy1ZSyrpY22neeVP0CAELHO3U9Ds/uXCRCJL0VXVbJMlFlEs0ShWQQnTJq62Dh/ayQzJz/Aj68iuH9GavwXIiGl0urrF9Se8IOQcp4WdEL5OZGJulu6u8cEp8SIkostCV3Gc0nm+udXZ6JYkI6J280ssTlzl1fJi6m8NXPeZOLc2U9+3sRk2HD0KQhe3jcFYbh75WTkNO+bgih3zPzl88jkLUy2LkJ5b/HyOZcvoNhfcXl1s9ETxeRmZu1m6s2hM750jk0U4m/Knzt/Zv9KKmbNz0hj2/9hMe4/EyqTGdwZAzR42SRZNysMmxtchRmKtwA8OWLrYTUpuE2SFGnyyJfBYhk3pPPdMYxBwsNE8+2WxTKiOt2SZJa65PDHwgyh0IgrSuiQ68zGntIMSsCeoqAJyoBEhSpBVaO51TBmXjh0Xv90vrGA437kQ1W7Zef9fk4j7mCJw8d0dwY4pDXJUkoOFP9UmFRiDvhS7ab6Xe2mvjmYgeSDvkQzUtUHcf13mx+mEvqcCCySg5t3l/3Tz2s1SshxtpD9o56J/sCChlgl/CB7oP3skfayJ9p9wjM2VnL6vFIYfwHoAHul/eyN9rF32ss+0R72mXazL9Q69isIFX7tdjNBar+BAK4qeaqtlSsy3CqX5HFfuaCAh8o5wSPljITHyiklPFVOKOO5ckwFL5UjqnitHFLDWzqApOjAGekBhZcozn+ygSeVUWGaKrPiaKmsCtFW2RVLR+VUDF2VW9H0VF5F0XfzH8oqg22rcrpT1beXZsO1civcM4/EU7wABWAPYqAu7IM/iAt5oDb0gpmwA9DjWnxNKIk5KSXHlIga0ny6ZWjmz3rZN+fk7ryVP7vjMlA2sP4ZqBH/c+4bXpFIMHUG+mR+Ii+eG8uJZkfG+o0BlCT/H6oxn+jL6E3vSetO7UrpTO5Iak9sS2iNbxnuVuL59x9QTmFCAHw2LUsltnEZqjENS1OLri9FPaq2JI3I6hI0IyqL0xr8kWSvVh8YqbthgOUWJR2aXYRMSGZhssHphcgFpV6vS6/k50neac/EPHrE906he2xu3aJ7pdg1MpdJviOTkDgmcITvEM8Brn0ce9h2sewAbMPagrEJbQPKOqQ1CKvgVuCcwDtFcIboHMkFsksUV6iu0XxD9x3DD0w/wcyDmgMxC2wGyDQvUzxN8jDB3Tg3510IP4RPoZXrkFYBztOBP8YCSUzB/DGubJJc7eR0xm5j3/IVU4gqQ7hlcvircNdfJSYIbzfjz2ymznrPsKRJk0HP64K7GGKAW2h4OsivGKTueRm4pWxl04DXmizublpj1FzvTfq0VMdDd7OJ+6r5osSvG1qFL49DEqDLm7bSBRHrtyPQCKD0sEM3qDFX0MAwbo790+MAsGaDTFAB4lfGY7kTXqluUX5aLRsgMHB50lv46+Kjop3jPiDk+0PAT0pvR/SkWyj+wJ/XuIvkWQzIyZbDh/vT1JwS/7HlcGH4gW6w03VLeFByqHCEkvsS7BfaHt/yzS74emm9xZPqTrE/2zdsNmxHDQUhu1mhQq/zlC87M4Fc6HnUdE+LxydonAIPB9uV//BhviCgl2zmLHBcx3peR5PXMcjruIvXMcBZ45ottfxXHHx76XbuqzM/oGHJp7PGWfe47mE5PJRwXUd3VndSHpVHoL1GiyvPB/88vlKdvCuf5pH25cBAI2RjIFDyVwMFl3We8pYBQ8raAPCT0vvXKspvv72oxP9Z5ctFiQcDmN8pKQXWWFzHI8cGsVadY0p/N0xGnNfZuRHubMDq7oShAB3rG+e5+wpOPT4BgrqNv8MCSZ3+fxsUtfsf8UJXWrPgsfIlPXk2uIBuTOEXBCTUrE75I1vltVp92IcJmTDEcFpqIe7SgIkNmBZa+Ds0r0aKZsJc5sp1iGfpohAKqVAKzZn8syP020tagbKgUy52rmgtA0zb4F9GljdxhzdL6pLFYwf9j9PmS8z3lAQTNz9AiecSnDiuIGixQ88uxzBoDh4vmoHPm6YQ8EUTCPlBY8jxk0YQ8Q/JuqO04YSPBbXYC6zU9Q2LBcytPik038NKKeoN9qzKmjNF5TIXUrIKlc0p6/cxQ28XdOwls0O4GkTRXwsPPP1IJycInITUNmNtttZ/StgBl/1gJ1MUySQVv7MuPJrflLGWWGOdlE0SbtUAtwxXWWYYgJ60LtbH5OIbMUAAV7jhHxZSYoJyllqFs6B1GGKJNRPKkK/GAPg7qQU8zhJ8a9oXmzGgOmP3NgY/tvcM9u1j91+0/wQt2PJLiUOcSKLPAxe0PhbWRAedkqScUovNvS4e026nrPSZ6nNbc3UYZcJ376vOUHWXtkR4Dh+2n9jE4btoMyx98D7pp3qL1YghVvwizfKTHNIpnJzUVccdiE+LtoaDU7QNEP9ctC0sTtF2QPwr0fbQnDSH2mrCGPmO4vEMpDWVgeprWUlmcqYPPN3SOQed0wm7J8vGeLbCbOBcRPt8wqXwPfPoZ/YxQVIrxgNdbCWsuQ19OfT66QZt6C20Exp8ulsoNAwdCo1CXw+NP13ThSahw6Hpp6tzILPONO0c1iblsqSVREtaxFhhDibqvcVvyXd3zu61J3FruFQFW/+q6CvvSztbzP1XWfB2hmoX2vpIuHBYC/lLL3OKWGpDZpkhLF4xZBkaE1NoXprmMjX2ARkiAjpEBsIQFSiE6ABCvCe1YVH9HZxxMG5Zw1XQyoS9x8Cb+xkH+M1+rg39DBUcu+4kFlGrkMpCjGDO4SusIHvmXcI3lWSxcR/dUhYX/M6rOnCWGomft7v/V/9FqxUXqxazEIyzFM6x+Iob//FhbTYCPytlmPA9PPF2bv82AyqJeKFVfPJtLNd9et/c8brznDNX/LGJs/5kTytjSBl1UCFOcoKRqL+l0h9XZKzpQvKo+ow901xbFMt7WrUCVfef//Xvw/rHHlz9oA3UcOWi6Lfo15W4rOx5ZU8JAWNRvatj9iyrVZFXSLHTSPaf3E7t2xikDcWl0DavSR8gqyqrA6rOcHl7wj7WUG9tAJaRl7PEbUu5gSqb3pZNXBn7mWF3oO4zQl4YJkNfNtbYp3Vru/YnQcgfhUl1MJhxgKHQVKBg3Xpp0MpY4ZMQomcpdMxEJom1JGiKqVYRp2CxrZmqfjaGj5hFXqZwASI2MJrYnTekpASgQVC2hQmI4SF542LCanIu86yOR1wXQW1Cq+X+BOBubf1ZidImaho1s9WlRsXB+EZ8wBosZJGcrIvVfp0C/sj4WHEZCr9QA2vb5EdJLdy6fSNgktaTW2s0ZYNFK+pibRk0XXZQaIaRZ/Jb8u6KP/ZTGHVE6nCpoPC0w1Bbbont4NOPxKyVuhpguQ7m2I/s6zHQu96aUnFuTlHyeS8obj9wqZChVimeTQSBVmh8hU+oCIkUEXlFnh5FDwVFgaKiyCjFKMYoxpAoEsYrxjNRMZFJiklAAZzNORBlCSwa8wjWtNE4BiHfCHfWzz5ee8iBcbpO9W8Hb/4Lz5T0E2NNcTVuV1Z3zcwz1g23O/hor2oxN8kvykEjgEYAjQAaATQCaATQCKARQCOARgCNABoBNAJoBNAIoBH8YgTZ4j1bL2Tb6bs6CcSo3scx6iawicQoyoy8aZPqkglcMoFLJnDJBC6ZwCUTuGQCl0ygncDm60HhvXkyTtemzK6BPzHKM/GSuSjih7mWlNsdHgW71cH0ml3cxSrQd1lboyprwQ5ka78BjwIt8AWhIBLkBT2CgqAoGCUYI0gE4wUTBZMECLrL2KiMyUXNicODjnBFHQeRNtP1lxkKCZ0xQUDJjYOmZi4mSJj3LxYPZW0+VJUSa03MtJ7W2pjNenlavxGYNxc7czTRts8Q5ox2ayfhtEe7EXED69JE7wjr6RNhA30j7iUy4j6iIu4nOsJG+lU2dazy7+gAX08HnMXpDtxHpxs8kCzJeDoeKlaBgz3iJaVtBA5Fpgx53kZgTTjaQXKEw3SJuJaUCEfoGnEdqRGO0i3ietIiHKMg4gbSIxynMOJGMiKcoCjiJjIjnKQ44mayIpyiJOIWsiOcpjTiVnIqZzpWzHITPwz7NfJZ1DR9xxAZ6WKbn4elWr5vvLHfXbrgn+ekZkMoTVU0Ho1qGOM5b3wFxE15QBe8KzgYbPL1EI627uWufV/r+/CNUosbRLlPlYVJquezjqYdNWhzN6ZDdTz8gVGiy1D9HPoGnjHb2BrWwBBvP4n00PDksKJvZ9nYzdqMd3fT2Y/y0ZxOctsCNQ/ASObGu52FUQbSvatU6fBg3kdTe3luYARhP3I3JO0pY5kX/nWAhZvpXjhbtKbkdmKCI82VgxBqWkVUJEVWFK7mbovbp5MhbGyWMFoYkPr6VN5tKfDHmr80lU1SZrQgGROUgUExlODJyXxoJEw2GVLEMYOnu9CXtblPN2i1+dCOtvDpbiFtMXRIWwp9XVv+dE2nrYQOa6ufrs6iZp1o2mbK8bFzifl5RfE5O9ZDxNYo/DeaT8wSt0saYPc0nVQBdMPP1zM+9DzNds1L6vql1vpqB5EXaJbf9RUYDDT5etuEOeYm0wL48dalAZfYqFeD3LKGK0hcRuES3nARk1fxQxi8jZU/iY0/gZ0/hoM/jpM/ios/gps/iAd/AE8+jBd/CG/+cNfTbDTsi0WaESzxf769NTObIECmIIKq8vTn4Wh0hdjQYg8cGDGDi6Xarrm4WQmPgV1wiHkLvJg4g1f9iUePLPs+FGYcsX3zMw9QcYnb/5y7tlNg1R/lc5cOI2VwwfyfgZQ96Iswm0mPb8+PiYnFVvsW5cxClQEWtAZYPS0L5e/ZANM3XPLftD751Rjn8KY0d+XwvoZ2Yfh7EfL6FMVcM+FD7o4BQIdjMzCL35ET1+qTRtHjUUxyqDgrGqfjUpP/3B4xdOdULoBYMlmVqaCmnNuAaW64vUAlrRu4L83pndNeY2/vnWEuavWpkkZdGEMvF/cZjpJjXuRObr65EL9hnzc7A5jHuaSyYHJgwXJCCwVGfu0FpfQdXJOffQkqzfLSqXxpKTw1jln0NpYdRKDYn1MKlcR3ma5Vnax+iKmOYLn4IS91tFAMl5CLgEmL6jbFKWpy9NHneQawJgPPAF8EVuiSY1DyyFEe8pIUsXkZQKgIhGm2oGeLlXd74S5vbcLqOgUPYpOHJtMexhfPTpZb2AQ5DxaAPZvBMcasj0VrW//xp9mxJJUWX5lN/P2ib8WoyU7v+L34ToxynW2gAq44q7N9tu2x23OQSVV/RVRkNmrY6cmsP3VVwVXmpdXhntyMXNU1ReQQiX4L48aJipsrnOnHwqmd89HMUsy5oNj52Jy6Hi5/AA0EG9BA+rkNSizQYoMnDvDFeXjgrmrF3Rc88IK3+4QLtAsnSucYr7UJ1cMum71497wNuNhrfSK42QM+Hv5GH09xmS/ndq74dM+aHRtMNHLDixSAhAQJBRIaJLxUaWEXCu4L78PAzxrhlJ9xyU+4xRsP8cJTPHgFbzHNTg+r2qLBCU4Ge4iF1tiaqXmQ2GVOJiXO2NAZdbeRNde3Hky6BBFVf5OUmdV8XELJNQI9/ntxYELq2RtoXaDVgLoeRpT0P9sy6TZPO+OAZNVKuUlHE5D9K46CqR1nLSDqHtvarxlaORmnlns61jXSgTigaFvbi9rPNgOZpZo4a+hpbXuMom44WVgdwCJiU74CaDtnXWeWcZmsvMnT4UzF6sOJ9JvKzjHxxuEnFnGvabu1krobI6X3RxmVOH35TbZi01PeZBeYxHK03cji937MME1zLHBYXaRFZxPhKS4UckxC/nTg2azoy5aOXa6xLNLprGyJmeVIg8MMd6AfuJVtpkCKWA99f0NIMlmLs42xwQx7nrbqJ6ZooVnmYhKmeJ0/5R1z4y1HelyD+Si9rAl0A28vrwmqm1d/ZGN2N5NtIHedqfkv2ySrro2dtoM//D/rlUGHoisi0jh1O5Ucx2CP7o1mbzPhm1TqDKsjHWU5D5upyK9qKfELCFPvNBtO/URbltHq2UWiMysT6Z1CixqA6Vu2Uep4B61twQ10uILRumAHCJ2x0wlbLdllzm7T9jRuL8P21m8f3fal3b7viGXlTKYNNtfYvMaabJiqZTtdbo+X94bzFUUq8QgKbGE7Cm/I5DzdvfT3GO423mW601zbUsuJqjNNFxp3BXsxN/K5wzp4d4kPsLgsAXUF8TzONxDOpLNbjlk8DxAdbXD0KVgziemqgd+eHqGuVpjVaWgzTfItOLJPw1RA9k4DHb+NmkxxWf31aaRg+hdDkXeJVCxDQbzNcCnCGi4ltBaobUqXromOWrnRVTWRBz6X7CfGrA+4kIO6gyGpaRPE0DF3TDQZR0CbzN1ejUfW4nvpL7pvw8n3ErPBPnSqMMq24WBTYwz2VljqOLepE0of1xTu8D3Llr44tsQyN6NSgPpu9r0Eav3JQ+1YcoE1FlJo1kqpWSeVZr3Umg3S02yUvmaTC8q2XapojwKV2J7ReKVpDkmhOSyl5ohUmqNSa45JT3Nc+poTMtCclKHmlMxpTstIcyYzfdsvCo9EDpJDeBQiMjUcM0udcTOWpeovrQZa9vqgeTUQ0RBiecdqrINjkJiMDbKvsj0vslJIbKv1gi/5m2Cogc5qmoBlkRMF1Vok/GbCxmxAZmGoC7k0jntLnFL2JtuwSTdvsh1MRJtvBzLyIVaNk0knF/OlK8MtdLL20gV2HixWbrvyQDnhYbgJ0XPc1FlMJdcytFrI4bc+vQw4zB3NzUIem+wLZpZzWQ7OMuJTdisOzWsVVgxOudS0EWZN62t08StryxqCdXY8W8+ZO71DLCmMDXNKySHTc6K5q/c7U6ZmP5Ok5ZLm17kMHLQu32vxFkyudU9qdEtel1JkAUsidyx4Sk33Xvf3JIx8RYICHUQNJCoIY8VWZ/tpHyaZrFL3pCw323Q/+5x0hdW0jCCzcTdtxminNdJYI027pHvOCBLWDOK3n394ymk9KNrIcB1+IdPFr21Q9wHRThZJ3ND11Q1NwPrAXI2Bw8YgwBaJ69snsbRjPx7KfusXo0TFlP52kA//v2Z9eQPfcqvw93lwTcT8NC52KM048sIhnB0juhGEMewYA7ocw0n7J3wlELCfR1r4JQZo1m/fkErBk82SLW1QiYKrb+F7q5P7OoUJb1DqKIb9xFLi02MgaLw45Cmkqn9rQSn3Uu8CyuxTcqhbnwK8OUvt+x608IMVsOU50w+pXBiDUcvC5PokSC4eAsIK2HcgDfu776Si5VVyvCv7wpLfbXBxe4qrt06VdNZ1MV4EC5aajOJd/vw/4kQc6pj1dKOrHDuYwBLUBDlBS9ATDINZq3YddXpdQpvLOqe5D1tvey/HPm/2BIxT4+Q4LU6PM+JMvdY/IR+8L26d2zyXrU97H47ezn3d6nICL/3GztJYRoU89kUOwIOhqQIRxQPF0PSwaSF9W8fp130rLivTiduAZ84rEV85+Nr6DRtnP5iJcspL/vhCtvXSAjzTHtaZ2BtpIrooLbzZFbMmQqq61P2FB0IWqZVV0TjqydO6LpyTS8EXZ7YGPKP3LtlJYNCNHmsxa4vjvbIlcY7q4nERDczOFBjGYFCxBhRQQAEFFJBQRW/LWMUYhVWMVU802zaK5dQCXBRMDs75Zu9FtDEAoLYm7l6Lmo8iDFOaQ2GK5+pM2uaynCOzsMbE2NogWVC8M4j/vLzILENFWzJZ7ozw07escpLWFYEEbEa/ot2yh8D2gW6LjSQMwnUbpv1OMijs7x52h8PqOI6r0zitzuGcuoRL6gk8oZ7BM+oFvPDUK7jkV3B56g1c0hvGC9x5hTvWjZXi2VIZqaNJTmUPPCXvo3dCZlC5wJXo+JXuC+AvpIhRQfcJd3hCXcIldQ7n1GmcVsdxXB3GYbUf+9Vu7Fbbx9qzqnnEPNmmrZCW3GoSi3QMwTCcyT1ZzaJOEiNxzN1yYPEkRBUlXrHP2MSx0rZIrFuDOlhc37eKSjAiLykClZJxm6Y8Iys+lcyAwKa/alPDoDEduyoX4jMP+UDMTYw1C7B0iVb6OEp6WJAa81JhKCVqKTzSHAgbwFpLZycmduiZNOEIhnrxuswiFttiGaqIRVZ7E6so4l4FY1ukvjXRLX3aqs377SsrVf92ymhlfEB25e/K/ENK4lpo9glFQmrPD7SQFHi+Ep5UpP2AhFQWP5mkr7TwAhIq0J706etkSSQEkRSUybqKjZJLEsPJYS4yoZDKeKBXEOV6dLhbeJGJLQ9zajxSLyCXS99mxLyG6DWpgL68eDBx5e6+GSFzkdFxUMiEYpL5LGFX9XRkT2tkT+33P554X2QK/19tMK3HpD6T2qkU5eZePmf+Jb+dF639FeNwjrJ2//yq2Jqau/Jqeaqyhlqe0O2P+MmKH8+tzK7OXaTPXLaABwv40B1Ad8BYhbEGpQ7defAxZD1Q7oVSARpndBrC4778+IoVlXnFE5flI/OpiP+c78aozPn2ZiaDH4wuJ8v8lUmTP1nxP/SlMaZg6aecM68xNhmCT4zF5CODosA2Z7Ytc5fMPFXqKbkREvqprDjDXEt4PxtbaFPP+Len0i/yf4XfIvMudq4WeX7O5curl8M9Kd/tRvx/6pLJl0xF3+TLzfdPfqevffK60ZlnrJuRF/b+evmZ7PzFZ7Jr9V+YOSde+2L/qio=';

const BASIC = [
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
const CAP2 = 200000000, CAPT = 270000000, CAP4 = 340000000;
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
  // Phase 2: deep DFS D=14 on hard cubes.
  for (const e of [...entries].sort(worstFirst)) {
    if (!e.best || e.best.len < 18) continue;
    for (const v of e.views) {
      if (e.best.len <= TARGET || totalNodes >= CAP2) break;
      fill(v.cube);
      const len = ex.solve_sp(B2, e.best.len - 1, TARGET, 14);
      totalNodes += ex.nodes_used();
      consider(e, len, v);
    }
  }
  // Phase 3: deep DFS D=13, large budget, top views of hardest cubes.
  for (const e of [...entries].sort(worstFirst)) {
    if (!e.best || e.best.len < 19) continue;
    const order = e.views.map((v, i) => i).sort((a, b) => e.viewLens[a] - e.viewLens[b]).slice(0, TOPK);
    for (const vi of order) {
      if (e.best.len <= TARGET || totalNodes >= CAPT) break;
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
    for (const v of e.views) {
      if (e.best.len <= TARGET || totalNodes >= CAP4) break;
      fill(v.cube);
      const len = ex.solve(B4, e.best.len - 1, TARGET);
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
