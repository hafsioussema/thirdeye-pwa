"""YOLOX-nano for ThirdEye plans: 6 classes, line and colour plans (no HSV jitter: the generator already varies colours). Mirrors YOLOX exps/default/yolox_nano.py."""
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
        self.max_epoch, self.no_aug_epochs = 25, 3  # about 2 hours on Kaggle T4 x2 (0.7 s per step, 32 tiles per GPU)
        self.data_dir = os.environ.get("PLAN_DATA", "/kaggle/working/synth")
        self.train_ann, self.val_ann = "instances_train2017.json", "instances_val2017.json"
        self.exp_name = "plan_detector_nano"

    # No YOLOX COCO evaluation during training: on dense tiles it runs out of RAM on Kaggle (process killed at epoch 5,
    # then again at the no-augmentation switch, where the trainer sets eval_interval = 1). The setter ignores both the
    # base class and the trainer; the checkpoint is saved every epoch (latest_ckpt.pth) and ml.eval.score scores it.
    @property
    def eval_interval(self):
        return 10_000

    @eval_interval.setter
    def eval_interval(self, _value):
        pass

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
