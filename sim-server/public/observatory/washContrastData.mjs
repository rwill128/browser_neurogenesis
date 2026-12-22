// Paired Archipelago replays. Light, usable light and energy are differences from neither washing.
// Payments and costs are outgoing. Energy samples follow elapsed ticks, including start and end.
export default [
  {"seed":1339,"scale":12,"from":21354,"ids":[5118,6184],"elapsed":[0,1,2,10,30,60,120,235,246],
    "runs": {
      "neither": [{"payments":0,"light":0,"usable":0,"cost":0,"otherSent":0,"energy":[0,0,0,0,0,0,0,0,0]},{"payments":0,"light":0,"usable":0,"cost":0,"otherSent":0,"energy":[0,0,0,0,0,0,0,0,0]}],
      "onlyA": [{"payments":246,"light":0,"usable":0,"cost":0.06342624,"otherSent":0,"energy":[0,-0.00043418,-0.00086646,-0.00425484,-0.01210394,-0.02101641,-0.03436148,-0.06059839,-0.06342624]},{"payments":0,"light":0.07638568,"usable":0.07474031,"cost":0,"otherSent":0.00111064,"energy":[0,0,0,0,0.00225822,0.01094501,0.03078927,0.06950607,0.07362967]}],
      "onlyB": [{"payments":0,"light":0.50860072,"usable":0.50860072,"cost":0,"otherSent":0,"energy":[0,0,0.00004914,0.00266879,0.02609584,0.07704079,0.22143761,0.48287641,0.5086007]},{"payments":246,"light":0,"usable":0.05337605,"cost":0.42485357,"otherSent":-0.00695188,"energy":[0,-0.00317845,-0.00315494,-0.00296512,-0.03203569,-0.09893935,-0.19358604,-0.34762848,-0.36452566]}],
      "natural": [{"payments":246,"light":0.51392342,"usable":0.51392342,"cost":0.06812151,"otherSent":0,"energy":[0,-0.00043418,-0.0008181,-0.00161787,0.01376663,0.05549159,0.18654165,0.42277615,0.44580191]},{"payments":246,"light":0.08167149,"usable":0.13363171,"cost":0.42977529,"otherSent":-0.00587142,"energy":[0,-0.00317845,-0.00315558,-0.00297046,-0.02972188,-0.0881711,-0.16303817,-0.27758389,-0.29027217]}]
    }
  },
  {"seed":1340,"scale":16,"from":12365,"ids":[4522,7005],"elapsed":[0,1,2,10,30,60,120,235],
    "runs": {
      "neither": [{"payments":0,"light":0,"usable":0,"cost":0,"otherSent":0,"energy":[0,0,0,0,0,0,0,0]},{"payments":0,"light":0,"usable":0,"cost":0,"otherSent":0,"energy":[0,0,0,0,0,0,0,0]}],
      "onlyA": [{"payments":5,"light":0,"usable":0.08607442,"cost":0.08604457,"otherSent":0,"energy":[0,-0.02011201,-0.02015832,0,0,0,0,0]},{"payments":0,"light":0.54748072,"usable":-0.00039828,"cost":0,"otherSent":0,"energy":[0,0,0,0,0,0,-1e-8,0]}],
      "onlyB": [{"payments":0,"light":0.91099478,"usable":0,"cost":0,"otherSent":0,"energy":[0,0,0,0,0,0,0,0]},{"payments":21,"light":0,"usable":0.21910556,"cost":0.21910556,"otherSent":0,"energy":[0,-0.01076306,-0.01076504,-0.010795,0,0,0,0]}],
      "natural": [{"payments":5,"light":0.91195798,"usable":0.08607562,"cost":0.08604578,"otherSent":0,"energy":[0,-0.02011201,-0.02018726,0,0,0,0,0]},{"payments":20,"light":0.54749418,"usable":0.21883848,"cost":0.21923676,"otherSent":0,"energy":[0,-0.01076306,-0.01081432,-0.01100075,0,0,-1e-8,0]}]
    }
  }
];
