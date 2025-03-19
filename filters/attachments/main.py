from pathlib import Path
import numpy as np


#file_path = Path("RP/models/entity/geometry.nothing.json")
#file_text = file_path.read_text()


#Path("RP/hello-from-local-filter.txt").write_text(file_text)
#Path("BP/hello-from-local-filter.txt").write_text("Hello from the behavior pack!")

initial_to_pivot = np.array([[1, 0, 0, 0], 
                             [0, 1, 0, 0], 
                             [0, 0, 1, 0], 
                             [0, 0, 0, 1]])

pivot_to_rotation = np.array([[1, 0, 0, 0], 
                              [0, 1, 0, 0], 
                              [0, 0, 1, 0], 
                              [0, 0, 0, 1]])

rotation_to_point = np.array([[1, 0, 0, 0], 
                              [0, 1, 0, 0], 
                              [0, 0, 1, 0], 
                              [0, 0, 0, 1]])

point_to_final = np.array([[0], 
                           [0], 
                           [0], 
                           [1]])

new_point_4 = np.dot(np.dot(np.dot(initial_to_pivot, pivot_to_rotation), rotation_to_point), point_to_final)
new_point = new_point_4[:-1, :]
print(new_point)