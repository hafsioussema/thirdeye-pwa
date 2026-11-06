"""YOLOX-nano for ThirdEye plans: 6 classes, line drawings (no colour jitter). Mirrors YOLOX exps/default/yolox_nano.py."""
import os

import torch.nn as nn
from yolox.exp import Exp as BaseExp


class Exp(BaseExp):
    def __init__(self):
        super().__init__()
        self.num_classes = 6
        self.depth, self.width = 0.33, 0.25
        self.input_size = self.test_size = (640, 640)
        self.random_size = (10, 20)
        self.mosaic_scale = (0.5, 1.5)
        self.mosaic_prob, self.enable_mixup, self.hsv_prob, self.flip_prob = 0.5, False, 0.0, 0.5
        self.max_epoch, self.no_aug_epochs, self.eval_interval = 60, 10, 5
        self.data_dir = os.environ.get("PLAN_DATA", "/kaggle/working/synth")
        self.train_ann, self.val_ann = "instances_train2017.json", "instances_val2017.json"
        self.exp_name = "plan_detector_nano"

    def get_model(self, sublinear=False):
        def init_yolo(module):
            for m in module.modules():
                if isinstance(m, nn.BatchNorm2d):
                    m.eps, m.momentum = 1e-3, 0.03

        if "model" not in self.__dict__:
            from yolox.models import YOLOPAFPN, YOLOX, YOLOXHead
            in_channels = [256, 512, 1024]
            backbone = YOLOPAFPN(self.depth, self.width, in_channels=in_channels, act=self.act, depthwise=True)
            head = YOLOXHead(self.num_classes, self.width, in_channels=in_channels, act=self.act, depthwise=True)
            self.model = YOLOX(backbone, head)
        self.model.apply(init_yolo)
        self.model.head.initialize_biases(1e-2)
        return self.model
