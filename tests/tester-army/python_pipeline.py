import sys, json, tempfile, subprocess
from pathlib import Path
import cv2
import numpy as np
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'src/python'))
from document_scanner import DocumentScanner
with tempfile.TemporaryDirectory(prefix='scanner-e2e-') as tmp:
 tmp=Path(tmp)
 # Four colored corners and black document edge provide orientation/geometry checks.
 image=np.full((100,140,3),30,np.uint8)
 corners=np.array([[15,12],[120,20],[110,87],[22,80]],np.float32)
 cv2.fillConvexPoly(image,corners.astype(int),(240,240,240))
 for point,color in zip(corners,[(0,0,255),(0,255,0),(255,0,0),(0,255,255)]):cv2.circle(image,tuple(point.astype(int)),6,color,-1)
 source=tmp/'input.png';cv2.imwrite(str(source),image)
 scanner=DocumentScanner(str(source)).detect_edges().compute_hough_transform().detect_lines().find_corners(corners).rectify_image(86,112)
 assert np.count_nonzero(scanner.edge_image)>100
 assert scanner.hough_transform['H'].max()>10
 assert 1<=len(scanner.detected_lines['peaks'])<=6
 for y,x,color in [(0,0,[0,0,255]),(0,85,[0,255,0]),(111,85,[255,0,0]),(111,0,[0,255,255])]:
  assert np.max(np.abs(scanner.rectified_image[y,x].astype(int)-color))<3
 output=tmp/'result.png';plots=tmp/'plots'
 args=[sys.executable,str(root/'src/python/document_scanner.py'),'--input',str(source),'--output',str(output),'--corners',json.dumps(corners.tolist()),'--width','86','--height','112','--visualizations',str(plots)]
 run=subprocess.run(args,capture_output=True,text=True,timeout=30)
 assert run.returncode==0,run.stderr
 summary=json.loads(run.stdout);assert summary['width']==86 and summary['height']==112
 assert cv2.imread(str(output)).shape==(112,86,3)
 assert len(list(plots.glob('*.png')))==5
 for plot in plots.glob('*.png'):assert cv2.imread(str(plot)).size>1000
 for bad in ['[[1,1],[1,1],[1,1],[1,1]]','[[1,2]]']:
  failed=subprocess.run(args[:args.index('--corners')]+['--corners',bad],capture_output=True,text=True,timeout=30)
  assert failed.returncode!=0 and 'Scanning failed' in failed.stderr
 try:scanner.save_rectified(str(tmp/'missing'/'output.png'))
 except OSError:pass
 else:raise AssertionError('silent failed save')
 blank=tmp/'blank.png';cv2.imwrite(str(blank),np.zeros((30,30,3),np.uint8))
 blankscan=DocumentScanner(str(blank)).detect_edges().compute_hough_transform().detect_lines()
 assert blankscan.detected_lines['peaks']==[]
 print(json.dumps({'pipeline':True,'plots':5,'shape':[112,86,3],'corner_colors':4,'invalid_inputs':2,'blank_lines':0,'failed_save':True}))
